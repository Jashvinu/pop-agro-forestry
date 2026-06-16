import { monthRange, shiftMonths } from "./dates.ts";
import { AIR_METRICS } from "./metric-catalog.ts";
import { ok, fail } from "./response.ts";
import { supabaseAdmin } from "./db.ts";
import {
  biomassRootShootConfig,
  CARBON_FRACTION,
  estimateBiomassCarbon,
} from "./biomass-model.ts";

type Point = { date: string; value: number | null };

const MONTHLY_CACHE = {
  "Cache-Control": "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400",
};
const STATIC_CACHE = {
  "Cache-Control": "public, max-age=300, s-maxage=604800, stale-while-revalidate=2592000",
};
const NO_STORE = { "Cache-Control": "no-store" };

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function appendUnique(base: unknown, addition: string) {
  const baseText = typeof base === "string" ? base.trim() : "";
  const additionText = addition.trim();
  if (!additionText) return baseText;
  if (!baseText) return additionText;
  return baseText.includes(additionText) ? baseText : `${baseText} ${additionText}`;
}

function avgWindow(points: Point[], start: string, end: string): number | null {
  const values = points.filter((p) => p.date >= start && p.date < end && p.value != null).map((p) => p.value as number);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function seasonalAnomaly(points: Point[], baselineStart: string, baselineEnd: string): Point[] {
  const monthlyMeans = new Map<number, number>();
  for (let month = 0; month < 12; month += 1) {
    const values = points
      .filter((point) => {
        const date = new Date(point.date);
        return point.date >= baselineStart &&
          point.date < baselineEnd &&
          date.getUTCMonth() === month &&
          point.value != null;
      })
      .map((point) => point.value as number);
    if (values.length) {
      monthlyMeans.set(month, values.reduce((sum, value) => sum + value, 0) / values.length);
    }
  }
  return points.map((point) => {
    if (point.value == null) return { date: point.date, value: null };
    const expected = monthlyMeans.get(new Date(point.date).getUTCMonth());
    return { date: point.date, value: expected == null ? null : point.value - expected };
  });
}

async function aoiFromRequest(req: Request) {
  const url = new URL(req.url);
  let siteId = url.searchParams.get("siteId") || url.searchParams.get("slug");
  let aoiId = url.searchParams.get("aoi_id") || url.searchParams.get("aoiId");
  if (!siteId && req.method === "POST") {
    const body = await req.clone().json().catch(() => ({}));
    siteId = body.siteId || body.slug;
    aoiId = body.aoi_id || body.aoiId;
  }
  if (!siteId && !aoiId) {
    throw new Error("siteId, slug, or aoi_id is required for cached Supabase endpoints");
  }

  let query = supabaseAdmin
    .from("aoi_api")
    .select("id, slug, name, chapter_id, buffer_meters, area_hectares")
    .limit(1);
  query = aoiId ? query.eq("id", aoiId) : query.eq("slug", siteId);
  const { data, error } = await query.single();
  if (error) throw error;
  return data;
}

function requestWindow(req: Request, defaults = { start: "2020-01-01", end: new Date().toISOString().slice(0, 10) }) {
  const url = new URL(req.url);
  return {
    start: url.searchParams.get("start") || defaults.start,
    end: url.searchParams.get("end") || defaults.end,
  };
}

async function snapshots(aoiId: string, metrics: string[], start: string, end: string) {
  const { data, error } = await supabaseAdmin
    .from("metric_snapshots")
    .select("metric_key, period_month, mean")
    .eq("aoi_id", aoiId)
    .in("metric_key", metrics)
    .gte("period_month", start)
    .lt("period_month", end)
    .order("period_month");
  if (error) throw error;
  return data ?? [];
}

function points(rows: any[], metricKey: string, start: string, end: string): Point[] {
  const byDate = new Map(rows.filter((row) => row.metric_key === metricKey).map((row) => [row.period_month, num(row.mean)]));
  return monthRange(start, end).map((m) => ({ date: m.startDate, value: byDate.get(m.startDate) ?? null }));
}

function fallbackRadarIndex(
  vvDb: number | null,
  vhDb: number | null,
  index: "rvi" | "dprvi" | "crossRatio",
): number | null {
  if (vvDb == null || vhDb == null) return null;
  const vv = 10 ** (vvDb / 10);
  const vh = 10 ** (vhDb / 10);
  const crossRatio = vh / Math.max(vv, 1e-8);
  if (index === "crossRatio") return crossRatio;
  if (index === "rvi") return (4 * vh) / Math.max(vv + vh, 1e-8);
  return Math.min(1, (crossRatio * (crossRatio + 3)) / Math.max((crossRatio + 1) ** 2, 1e-8));
}

function radarIndexPoints(stored: Point[], vv: Point[], vh: Point[], index: "rvi" | "dprvi" | "crossRatio"): Point[] {
  const vvByDate = new Map(vv.map((point) => [point.date, point.value]));
  const vhByDate = new Map(vh.map((point) => [point.date, point.value]));
  return stored.map((point) => ({
    date: point.date,
    value: point.value ?? fallbackRadarIndex(vvByDate.get(point.date) ?? null, vhByDate.get(point.date) ?? null, index),
  }));
}

export async function vegetationResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { start, end } = requestWindow(req);
    const rows = await snapshots(aoi.id, [
      "greenness",
      "ndvi_reference",
      "canopy_density",
      "leaf_vigour",
      "soil_adjusted_greenness",
      "burn_severity",
    ], start, end);
    const kndvi = points(rows, "greenness", start, end);
    const ndvi = points(rows, "ndvi_reference", start, end);
    const baselineKndvi = avgWindow(kndvi, start, "2022-01-01");
    const currentKndvi = avgWindow(kndvi, shiftMonths(end, -6), end);
    const kndviAnomaly = seasonalAnomaly(kndvi, start, "2022-01-01");
    const { data: frame } = await supabaseAdmin
      .from("map_frames")
      .select("public_url")
      .eq("aoi_id", aoi.id)
      .eq("metric_key", "greenness")
      .order("period_month", { ascending: false })
      .limit(1)
      .maybeSingle();
    return ok({
      label: aoi.name,
      start,
      end,
      series: {
        kndvi: { metric: "kNDVI", unit: "", points: kndvi },
        ndvi: { metric: "NDVI", unit: "", points: ndvi },
        evi: { metric: "EVI", unit: "", points: points(rows, "canopy_density", start, end) },
        ndre: { metric: "NDRE", unit: "", points: points(rows, "leaf_vigour", start, end) },
        msavi2: { metric: "MSAVI2", unit: "", points: points(rows, "soil_adjusted_greenness", start, end) },
        nbr: { metric: "NBR", unit: "", points: points(rows, "burn_severity", start, end) },
        kndviAnomaly: { metric: "kNDVI phenology anomaly", unit: "", points: kndviAnomaly },
      },
      baselineKndvi,
      currentKndvi,
      deltaKndvi: baselineKndvi != null && currentKndvi != null ? currentKndvi - baselineKndvi : null,
      baselineNdvi: baselineKndvi,
      currentNdvi: currentKndvi,
      delta: baselineKndvi != null && currentKndvi != null ? currentKndvi - baselineKndvi : null,
      baselineMethod: "Phenology-aware monthly anomaly uses same-calendar-month kNDVI means from the 2020-2021 baseline window.",
      tileUrl: frame?.public_url,
    }, 200, rows.length ? MONTHLY_CACHE : NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "vegetation failed", 500);
  }
}

export async function sarResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { start, end } = requestWindow(req);
    const rows = await snapshots(aoi.id, [
      "radar_surface",
      "radar_structure",
      "radar_rvi",
      "radar_dprvi",
      "radar_cross_ratio",
      "palsar2_hv",
    ], start, end);
    const vv = points(rows, "radar_surface", start, end);
    const vh = points(rows, "radar_structure", start, end);
    const rvi = radarIndexPoints(points(rows, "radar_rvi", start, end), vv, vh, "rvi");
    const dprvi = radarIndexPoints(points(rows, "radar_dprvi", start, end), vv, vh, "dprvi");
    const crossRatio = radarIndexPoints(points(rows, "radar_cross_ratio", start, end), vv, vh, "crossRatio");
    return ok({
      label: aoi.name,
      series: {
        vv: { metric: "VV", unit: "dB", points: vv },
        vh: { metric: "VH", unit: "dB", points: vh },
        rvi: { metric: "RVI", unit: "", points: rvi },
        dprvi: { metric: "DpRVI", unit: "", points: dprvi },
        crossRatio: { metric: "VH/VV", unit: "ratio", points: crossRatio },
        palsar2Hv: { metric: "PALSAR-2 HV", unit: "dB", points: points(rows, "palsar2_hv", start, end) },
      },
    }, 200, rows.length ? MONTHLY_CACHE : NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "sar failed", 500);
  }
}

export async function biomassResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { data, error } = await supabaseAdmin.from("biomass_estimates").select("*").eq("aoi_id", aoi.id).maybeSingle();
    if (error) throw error;
    const rootShoot = biomassRootShootConfig(aoi);
    const areaHa = num(data?.area_hectares) ?? num(aoi.area_hectares) ?? 0;
    const agbMgPerHa = num(data?.agb_mg_per_ha) ?? 0;
    const estimate = estimateBiomassCarbon({
      areaHa,
      agbMgHa: agbMgPerHa,
      agbSeMgHa: num(data?.agb_se_mg_per_ha),
      rootShoot,
      carbonFraction: num(data?.carbon_fraction) ?? CARBON_FRACTION,
    });
    const totalAgbMg = num(data?.total_agb_mg) ?? estimate.totalAgbMg;
    const hasRootRange = rootShoot.min !== rootShoot.max;
    const belowgroundBiomassMg = hasRootRange
      ? estimate.belowgroundBiomassMg
      : num(data?.belowground_biomass_mg) ?? estimate.belowgroundBiomassMg;
    const totalBiomassMg = hasRootRange
      ? estimate.totalBiomassMg
      : num(data?.total_biomass_mg) ?? estimate.totalBiomassMg;
    const totalCMg = hasRootRange ? estimate.carbonMg : num(data?.carbon_mg) ?? estimate.carbonMg;
    const tCO2e = hasRootRange ? estimate.totalCo2eT : num(data?.co2e_tonnes) ?? estimate.totalCo2eT;
    const methodNote = appendUnique(data?.method_note, rootShoot.methodNote) ||
      "Context job has not populated biomass for this AOI yet.";
    const uncertaintyNote = appendUnique(data?.uncertainty_note, rootShoot.uncertaintyNote);
    return ok({
      label: aoi.name,
      bufferHectares: areaHa,
      agbMgPerHa,
      totalAgbMg,
      aboveGroundCo2eT: estimate.aboveGroundCo2eT,
      belowgroundBiomassMg,
      belowgroundBiomassMgMin: estimate.belowgroundBiomassMgMin,
      belowgroundBiomassMgMax: estimate.belowgroundBiomassMgMax,
      totalBiomassMg,
      totalBiomassMgMin: estimate.totalBiomassMgMin,
      totalBiomassMgMax: estimate.totalBiomassMgMax,
      totalCMg,
      totalCMgMin: estimate.carbonMgMin,
      totalCMgMax: estimate.carbonMgMax,
      tCO2e,
      tCO2eMin: estimate.totalCo2eTMin,
      tCO2eMax: estimate.totalCo2eTMax,
      agbLo95MgPerHa: num(data?.agb_lo95_mg_per_ha),
      agbHi95MgPerHa: num(data?.agb_hi95_mg_per_ha),
      co2eLo95: num(data?.co2e_lo95),
      co2eHi95: num(data?.co2e_hi95),
      rootShootRatio: num(data?.root_shoot_ratio) ?? rootShoot.ratio,
      rootShootRatioMin: rootShoot.min,
      rootShootRatioMax: rootShoot.max,
      carbonFraction: num(data?.carbon_fraction) ?? CARBON_FRACTION,
      confidence: num(data?.confidence),
      ipccTier: rootShoot.ipccTierOverride ?? data?.ipcc_tier ?? null,
      mrvTierLabel: rootShoot.label,
      source: data?.source ?? "pending",
      methodNote,
      uncertaintyNote: uncertaintyNote || null,
      estimateScope:
        "Satellite screening estimate of standing biomass/carbon in the buffer; not verified POP-attributable carbon removal.",
    }, 200, data ? STATIC_CACHE : NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "biomass failed", 500);
  }
}

export async function airQualityResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const url = new URL(req.url);
    const gas = (url.searchParams.get("gas") || "NO2").toUpperCase();
    const cfg = AIR_METRICS[gas];
    if (!cfg) return fail(`Unsupported gas: ${gas}`, 400);
    const { start, end } = requestWindow(req, { start: "2019-01-01", end: new Date().toISOString().slice(0, 10) });
    const rows = await snapshots(aoi.id, [cfg.metricKey], start, end);
    return ok(
      { label: aoi.name, gas, unit: cfg.unit, series: points(rows, cfg.metricKey, start, end), pm: null },
      200,
      rows.length ? MONTHLY_CACHE : NO_STORE,
    );
  } catch (error) {
    return fail(error instanceof Error ? error.message : "air-quality failed", 500);
  }
}

export async function climateResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { start, end } = requestWindow(req);
    const rows = await snapshots(aoi.id, ["rainfall", "ground_heat", "air_temp", "soil_moisture", "landsat_surface_temp"], start, end);
    const { data: fireRows, error } = await supabaseAdmin
      .from("metric_snapshots")
      .select("period_month, mean")
      .eq("aoi_id", aoi.id)
      .eq("metric_key", "fire_activity")
      .order("period_month");
    if (error) throw error;
    return ok({
      label: aoi.name,
      rainfall: { metric: "Rainfall", unit: "mm/month", points: points(rows, "rainfall", start, end) },
      lst: { metric: "MODIS LST (Day)", unit: "C", points: points(rows, "ground_heat", start, end) },
      landsatLst: { metric: "Landsat 8/9 LST", unit: "C", points: points(rows, "landsat_surface_temp", start, end) },
      era5Temp: { metric: "ERA5 2 m temp", unit: "C", points: points(rows, "air_temp", start, end) },
      soilMoisture: { metric: "ERA5 soil moisture (0-7 cm)", unit: "m3/m3", points: points(rows, "soil_moisture", start, end) },
      fires: (fireRows ?? []).map((row) => ({ year: Number(String(row.period_month).slice(0, 4)), count: Math.round(num(row.mean) ?? 0) })),
    }, 200, rows.length || (fireRows?.length ?? 0) ? MONTHLY_CACHE : NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "climate failed", 500);
  }
}

export async function landContextResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { data: land, error: landError } = await supabaseAdmin.from("land_cover").select("*").eq("aoi_id", aoi.id).maybeSingle();
    if (landError) throw landError;
    const { data: loss, error: lossError } = await supabaseAdmin.from("forest_loss").select("year, area_hectares").eq("aoi_id", aoi.id).order("year");
    if (lossError) throw lossError;
    const { data: chm, error: chmError } = await supabaseAdmin
      .from("chm_snapshots")
      .select("source, period_date, mean_height_m, p90_height_m, area_above_3m_ha, height_se_m, coverage_fraction")
      .eq("aoi_id", aoi.id)
      .order("source");
    if (chmError) throw chmError;
    const { data: covariates, error: covariatesError } = await supabaseAdmin
      .from("aoi_covariates")
      .select("computed_at, dynamic_world, terrain, hls, landsat, matching_features, data_gaps")
      .eq("aoi_id", aoi.id)
      .maybeSingle();
    if (covariatesError) throw covariatesError;
    const { data: controls, error: controlsError } = await supabaseAdmin
      .from("matched_control_candidates")
      .select("candidate_key, centroid, distance_km, match_score, selected, covariates")
      .eq("aoi_id", aoi.id)
      .order("match_score", { ascending: false })
      .limit(20);
    if (controlsError) throw controlsError;
    const byYear = (loss ?? []).map((row) => ({ year: Number(row.year), areaHa: num(row.area_hectares) ?? 0 }));
    return ok({
      label: aoi.name,
      worldCover: land?.classes ?? [],
      canopyHeight: (chm ?? []).map((row) => ({
        source: row.source,
        date: row.period_date,
        meanHeightM: num(row.mean_height_m),
        p90HeightM: num(row.p90_height_m),
        areaAbove3mHa: num(row.area_above_3m_ha),
        heightSeM: num(row.height_se_m),
        coverageFraction: num(row.coverage_fraction),
      })),
      forestLoss: {
        bufferKm: 5,
        totalHa: byYear.reduce((sum, row) => sum + row.areaHa, 0),
        byYear,
      },
      baselineNdvi2020: num(land?.baseline_ndvi_2020),
      baselineKndvi2020: num(land?.baseline_kndvi_2020),
      harmonicBaseline: land?.harmonic_baseline ?? null,
      covariates: covariates
        ? {
          computedAt: covariates.computed_at,
          dynamicWorld: covariates.dynamic_world ?? {},
          terrain: covariates.terrain ?? {},
          hls: covariates.hls ?? {},
          landsat: covariates.landsat ?? {},
          matchingFeatures: covariates.matching_features ?? {},
          dataGaps: covariates.data_gaps ?? [],
        }
        : null,
      matchedControls: (controls ?? []).map((row) => ({
        candidateKey: row.candidate_key,
        centroid: row.centroid,
        distanceKm: num(row.distance_km),
        matchScore: num(row.match_score),
        selected: Boolean(row.selected),
        covariates: row.covariates ?? {},
      })),
    }, 200, land || byYear.length || (chm?.length ?? 0) ? STATIC_CACHE : NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "land-context failed", 500);
  }
}

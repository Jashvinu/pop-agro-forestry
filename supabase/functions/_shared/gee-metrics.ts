import { ee, evaluate, getThumbURL, initializeEarthEngine } from "./earth-engine.ts";
import { monthRange } from "./dates.ts";
import { boundsFromGeometry, GeoJsonPolygon, yyyyMm } from "./geo.ts";
import { MAP_METRICS, METRIC_VIS } from "./metric-catalog.ts";
import { projectPublicUrl, supabaseAdmin } from "./db.ts";
import {
  biomassRootShootConfig,
  CARBON_FRACTION,
  CARBON_FRACTION_SE,
  estimateBiomassCarbon,
} from "./biomass-model.ts";

export interface ProcessingTarget {
  aoi_id: string;
  aoi_slug: string;
  aoi_name: string;
  chapter_id?: string | null;
  geometry: GeoJsonPolygon;
  bounds?: [[number, number], [number, number]];
  buffer_meters?: number | null;
}

export interface SnapshotRow {
  aoi_id: string;
  metric_key: string;
  period_month: string;
  mean: number | null;
  min?: number | null;
  max?: number | null;
  stddev?: number | null;
  pixel_count?: number | null;
  observed_image_count?: number | null;
  expected_observation_count?: number | null;
  temporal_completeness?: number | null;
  spatial_coverage?: number | null;
  sensor_agreement?: number | null;
  counterfactual_stability?: number | null;
  quality_components?: Record<string, number | null>;
  quality?: number | null;
}

const SCALE_S2 = 10;
const SCALE_S1 = 10;
const SCALE_DYNAMIC_WORLD = 10;
const SCALE_HLS = 30;
const SCALE_LANDSAT_ST = 100;
function numberOrNull(value: unknown): number | null {
  if (value == null) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function imageStats(image: any, aoi: any, scale: number) {
  const reducer = ee.Reducer.mean()
    .combine({ reducer2: ee.Reducer.min(), sharedInputs: true })
    .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
    .combine({ reducer2: ee.Reducer.stdDev(), sharedInputs: true })
    .combine({ reducer2: ee.Reducer.count(), sharedInputs: true });

  return image.reduceRegion({
    reducer,
    geometry: aoi,
    scale,
    maxPixels: 1e9,
    bestEffort: true,
  });
}

function clamp01(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

function meanNonNull(values: Array<number | null | undefined>): number | null {
  const clean = values.filter((value): value is number => value != null && Number.isFinite(value));
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : null;
}

function applyQuality(row: SnapshotRow, components: Record<string, number | null>) {
  row.temporal_completeness = components.temporal_completeness ?? null;
  row.spatial_coverage = components.spatial_coverage ?? null;
  row.sensor_agreement = components.sensor_agreement ?? null;
  row.counterfactual_stability = components.counterfactual_stability ?? null;
  row.quality_components = components;
  row.quality = row.mean == null
    ? 0
    : meanNonNull([
      components.temporal_completeness,
      components.spatial_coverage,
      components.sensor_agreement,
      components.counterfactual_stability,
    ]) ?? 1;
}

function updateSensorAgreement(row: SnapshotRow, agreement: number | null) {
  const components = {
    ...(row.quality_components ?? {}),
    sensor_agreement: agreement,
  };
  applyQuality(row, components);
}

function attachOpticalRadarAgreement(rows: SnapshotRow[]) {
  const greennessByMonth = new Map<string, SnapshotRow>();
  const radarByMonth = new Map<string, SnapshotRow>();
  for (const row of rows) {
    if (row.metric_key === "greenness") greennessByMonth.set(row.period_month, row);
    if (row.metric_key === "radar_dprvi") radarByMonth.set(row.period_month, row);
  }

  for (const [month, greenness] of greennessByMonth) {
    const radar = radarByMonth.get(month);
    if (!radar || greenness.mean == null || radar.mean == null) continue;
    const agreement = clamp01(1 - Math.abs(greenness.mean - radar.mean));
    updateSensorAgreement(greenness, agreement);
    updateSensorAgreement(radar, agreement);
  }
}

interface SnapshotOptions {
  expectedObservationCount?: number | null;
  expectedPixelCount?: number | null;
  sensorAgreement?: number | null;
  counterfactualStability?: number | null;
}

function snapshot(
  target: ProcessingTarget,
  metricKey: string,
  date: string,
  props: Record<string, unknown>,
  band: string,
  observed: number | null,
  options: SnapshotOptions = {},
): SnapshotRow {
  const mean = numberOrNull(props[`${band}_mean`]);
  const pixelCount = numberOrNull(props[`${band}_count`]);
  const temporalCompleteness = observed == null || !options.expectedObservationCount
    ? null
    : clamp01(observed / options.expectedObservationCount);
  const spatialCoverage = pixelCount == null || !options.expectedPixelCount
    ? null
    : clamp01(pixelCount / options.expectedPixelCount);
  const row: SnapshotRow = {
    aoi_id: target.aoi_id,
    metric_key: metricKey,
    period_month: date,
    mean,
    min: numberOrNull(props[`${band}_min`]),
    max: numberOrNull(props[`${band}_max`]),
    stddev: numberOrNull(props[`${band}_stdDev`]),
    pixel_count: pixelCount == null ? null : Math.round(pixelCount),
    observed_image_count: observed,
    expected_observation_count: options.expectedObservationCount == null
      ? null
      : Math.round(options.expectedObservationCount),
  };
  applyQuality(row, {
    temporal_completeness: temporalCompleteness,
    spatial_coverage: spatialCoverage,
    sensor_agreement: options.sensorAgreement ?? null,
    counterfactual_stability: options.counterfactualStability ?? null,
  });
  return row;
}

function maskS2(image: any): any {
  const scl = image.select("SCL");
  const mask = scl
    .neq(3)
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));
  return image.updateMask(mask).divide(10000).copyProperties(image, ["system:time_start"]);
}

function s2Collection(aoi: any, start: string, end: string): any {
  return ee
    .ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
    .filterBounds(aoi)
    .filterDate(start, end)
    .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 60))
    .map(maskS2);
}

function withS2Indices(image: any): any {
  const nir = image.select("B8");
  const red = image.select("B4");
  const green = image.select("B3");
  const swir2 = image.select("B12");
  const ndvi = image.normalizedDifference(["B8", "B4"]).rename("ndvi");
  const sigma = nir.add(red).multiply(0.5);
  const kndvi = nir
    .subtract(red)
    .pow(2)
    .divide(sigma.pow(2).multiply(2).max(1e-6))
    .tanh()
    .rename("kndvi");
  const evi = image
    .expression("2.5 * ((NIR - RED) / (NIR + 6 * RED - 7.5 * BLUE + 1))", {
      NIR: nir,
      RED: red,
      BLUE: image.select("B2"),
    })
    .rename("evi");
  const ndre = image.normalizedDifference(["B8", "B5"]).rename("ndre");
  const ndmi = image.normalizedDifference(["B8", "B11"]).rename("ndmi");
  const msavi2 = image
    .expression("(2 * NIR + 1 - sqrt(pow(2 * NIR + 1, 2) - 8 * (NIR - RED))) / 2", {
      NIR: nir,
      RED: red,
    })
    .rename("msavi2");
  const osavi = nir.subtract(red).multiply(1.16).divide(nir.add(red).add(0.16)).rename("osavi");
  const nbr = nir.subtract(swir2).divide(nir.add(swir2)).rename("nbr");
  const gci = nir.divide(green.max(1e-6)).subtract(1).rename("gci");
  return image.addBands([kndvi, ndvi, evi, ndre, ndmi, msavi2, osavi, nbr, gci]);
}

function s1Collection(aoi: any, start: string, end: string): any {
  return ee
    .ImageCollection("COPERNICUS/S1_GRD")
    .filterBounds(aoi)
    .filterDate(start, end)
    .filter(ee.Filter.eq("instrumentMode", "IW"))
    .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
    .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VH"))
    .filter(ee.Filter.eq("orbitProperties_pass", "DESCENDING"));
}

function withS1Indices(image: any): any {
  const vvDb = image.select("VV");
  const vhDb = image.select("VH");
  const vv = ee.Image(10).pow(vvDb.divide(10));
  const vh = ee.Image(10).pow(vhDb.divide(10));
  const ratio = vh.divide(vv.max(1e-8)).rename("cross_ratio");
  const rvi = vh.multiply(4).divide(vv.add(vh).max(1e-8)).rename("rvi");
  const dprvi = ratio
    .multiply(ratio.add(3))
    .divide(ratio.add(1).pow(2).max(1e-8))
    .min(1)
    .rename("dprvi");
  return image.addBands([rvi, dprvi, ratio]);
}

function maskHls(image: any, redBand: string, nirBand: string, swir1Band: string, swir2Band: string): any {
  const fmask = image.select("Fmask");
  const clear = fmask
    .bitwiseAnd(1 << 0)
    .eq(0)
    .and(fmask.bitwiseAnd(1 << 1).eq(0))
    .and(fmask.bitwiseAnd(1 << 2).eq(0))
    .and(fmask.bitwiseAnd(1 << 3).eq(0))
    .and(fmask.bitwiseAnd(1 << 4).eq(0));
  return image
    .select([redBand, nirBand, swir1Band, swir2Band], ["red", "nir", "swir1", "swir2"])
    .multiply(0.0001)
    .updateMask(clear)
    .copyProperties(image, ["system:time_start"]);
}

function hlsCollection(aoi: any, start: string, end: string): any {
  const s30 = ee
    .ImageCollection("NASA/HLS/HLSS30/v002")
    .filterBounds(aoi)
    .filterDate(start, end)
    .map((image: any) => maskHls(image, "B4", "B8A", "B11", "B12"));
  const l30 = ee
    .ImageCollection("NASA/HLS/HLSL30/v002")
    .filterBounds(aoi)
    .filterDate(start, end)
    .map((image: any) => maskHls(image, "B4", "B5", "B6", "B7"));
  return s30.merge(l30);
}

function withHlsIndices(image: any): any {
  const nir = image.select("nir");
  const red = image.select("red");
  const sigma = nir.add(red).multiply(0.5);
  const kndvi = nir
    .subtract(red)
    .pow(2)
    .divide(sigma.pow(2).multiply(2).max(1e-6))
    .tanh()
    .rename("hls_kndvi");
  const ndmi = image.normalizedDifference(["nir", "swir1"]).rename("hls_ndmi");
  const nbr = image.normalizedDifference(["nir", "swir2"]).rename("hls_nbr");
  return image.addBands([kndvi, ndmi, nbr]);
}

function dynamicWorldCollection(aoi: any, start: string, end: string): any {
  return ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1")
    .filterBounds(aoi)
    .filterDate(start, end)
    .select(["trees", "crops", "bare", "built"]);
}

function maskLandsatSurfaceTemperature(image: any): any {
  const qa = image.select("QA_PIXEL");
  const clear = qa
    .bitwiseAnd(1 << 1)
    .eq(0)
    .and(qa.bitwiseAnd(1 << 2).eq(0))
    .and(qa.bitwiseAnd(1 << 3).eq(0))
    .and(qa.bitwiseAnd(1 << 4).eq(0))
    .and(qa.bitwiseAnd(1 << 5).eq(0));
  return image
    .select("ST_B10")
    .multiply(0.00341802)
    .add(149.0)
    .subtract(273.15)
    .rename("landsat_surface_temp")
    .updateMask(clear)
    .copyProperties(image, ["system:time_start"]);
}

function landsatSurfaceTempCollection(aoi: any, start: string, end: string): any {
  const l8 = ee.ImageCollection("LANDSAT/LC08/C02/T1_L2").filterBounds(aoi).filterDate(start, end);
  const l9 = ee.ImageCollection("LANDSAT/LC09/C02/T1_L2").filterBounds(aoi).filterDate(start, end);
  return l8.merge(l9).map(maskLandsatSurfaceTemperature);
}

function emptyImage(bands: string[]) {
  return ee.Image(bands.map(() => 0)).rename(bands).updateMask(ee.Image(0));
}

function eeAoi(target: ProcessingTarget) {
  return ee.Geometry(target.geometry);
}

export async function computeMetricSnapshots(
  target: ProcessingTarget,
  start: string,
  end: string,
  metricKey?: string | null,
): Promise<SnapshotRow[]> {
  await initializeEarthEngine();
  const aoi = eeAoi(target);
  const wanted = new Set(metricKey ? [metricKey] : []);
  const include = (key: string) => !metricKey || wanted.has(key);
  const includeFireActivity = metricKey === "fire_activity" || (!metricKey && start.slice(5, 7) === "01");
  const includePalsar = metricKey === "palsar2_hv" || (!metricKey && start.slice(5, 7) === "01");
  const rows: SnapshotRow[] = [];
  const radarIndexRows: Record<string, unknown>[] = [];

  if ([
    "greenness",
    "ndvi_reference",
    "canopy_density",
    "leaf_vigour",
    "plant_moisture",
    "soil_adjusted_greenness",
    "burn_severity",
  ].some(include)) {
    const expectedPixels = aoi.area(1).divide(SCALE_S2 * SCALE_S2);
    const features = monthRange(start, end).map((m) => {
      const col = s2Collection(aoi, m.startDate, m.endDate);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          emptyImage(["kndvi", "ndvi", "evi", "ndre", "ndmi", "msavi2", "nbr"]),
          ee.ImageCollection(col.map(withS2Indices)).mean().select(["kndvi", "ndvi", "evi", "ndre", "ndmi", "msavi2", "nbr"]),
        ),
      );
      const dict = imageStats(img, aoi, SCALE_S2);
      return ee.Feature(null, {
        date: m.startDate,
        observed: col.size(),
        expected_pixels: expectedPixels,
        kndvi_mean: dict.get("kndvi_mean"),
        kndvi_min: dict.get("kndvi_min"),
        kndvi_max: dict.get("kndvi_max"),
        kndvi_stdDev: dict.get("kndvi_stdDev"),
        kndvi_count: dict.get("kndvi_count"),
        ndvi_mean: dict.get("ndvi_mean"),
        ndvi_min: dict.get("ndvi_min"),
        ndvi_max: dict.get("ndvi_max"),
        ndvi_stdDev: dict.get("ndvi_stdDev"),
        ndvi_count: dict.get("ndvi_count"),
        evi_mean: dict.get("evi_mean"),
        evi_min: dict.get("evi_min"),
        evi_max: dict.get("evi_max"),
        evi_stdDev: dict.get("evi_stdDev"),
        evi_count: dict.get("evi_count"),
        ndre_mean: dict.get("ndre_mean"),
        ndre_min: dict.get("ndre_min"),
        ndre_max: dict.get("ndre_max"),
        ndre_stdDev: dict.get("ndre_stdDev"),
        ndre_count: dict.get("ndre_count"),
        ndmi_mean: dict.get("ndmi_mean"),
        ndmi_min: dict.get("ndmi_min"),
        ndmi_max: dict.get("ndmi_max"),
        ndmi_stdDev: dict.get("ndmi_stdDev"),
        ndmi_count: dict.get("ndmi_count"),
        msavi2_mean: dict.get("msavi2_mean"),
        msavi2_min: dict.get("msavi2_min"),
        msavi2_max: dict.get("msavi2_max"),
        msavi2_stdDev: dict.get("msavi2_stdDev"),
        msavi2_count: dict.get("msavi2_count"),
        nbr_mean: dict.get("nbr_mean"),
        nbr_min: dict.get("nbr_min"),
        nbr_max: dict.get("nbr_max"),
        nbr_stdDev: dict.get("nbr_stdDev"),
        nbr_count: dict.get("nbr_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const observed = numberOrNull(p.observed);
      const expectedPixelCount = numberOrNull(p.expected_pixels);
      const opts = { expectedObservationCount: 3, expectedPixelCount };
      if (include("greenness")) rows.push(snapshot(target, "greenness", p.date, p, "kndvi", observed, opts));
      if (include("ndvi_reference")) rows.push(snapshot(target, "ndvi_reference", p.date, p, "ndvi", observed, opts));
      if (include("canopy_density")) rows.push(snapshot(target, "canopy_density", p.date, p, "evi", observed, opts));
      if (include("leaf_vigour")) rows.push(snapshot(target, "leaf_vigour", p.date, p, "ndre", observed, opts));
      if (include("plant_moisture")) rows.push(snapshot(target, "plant_moisture", p.date, p, "ndmi", observed, opts));
      if (include("soil_adjusted_greenness")) rows.push(snapshot(target, "soil_adjusted_greenness", p.date, p, "msavi2", observed, opts));
      if (include("burn_severity")) rows.push(snapshot(target, "burn_severity", p.date, p, "nbr", observed, opts));
    }
  }

  if ([
    "dynamic_tree_probability",
    "dynamic_crop_probability",
    "dynamic_bare_probability",
    "dynamic_built_probability",
  ].some(include)) {
    const expectedPixels = aoi.area(1).divide(SCALE_DYNAMIC_WORLD * SCALE_DYNAMIC_WORLD);
    const features = monthRange(start, end).map((m) => {
      const col = dynamicWorldCollection(aoi, m.startDate, m.endDate);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          emptyImage(["trees", "crops", "bare", "built"]),
          col.mean().select(["trees", "crops", "bare", "built"]),
        ),
      );
      const dict = imageStats(img, aoi, SCALE_DYNAMIC_WORLD);
      return ee.Feature(null, {
        date: m.startDate,
        observed: col.size(),
        expected_pixels: expectedPixels,
        trees_mean: dict.get("trees_mean"),
        trees_min: dict.get("trees_min"),
        trees_max: dict.get("trees_max"),
        trees_stdDev: dict.get("trees_stdDev"),
        trees_count: dict.get("trees_count"),
        crops_mean: dict.get("crops_mean"),
        crops_min: dict.get("crops_min"),
        crops_max: dict.get("crops_max"),
        crops_stdDev: dict.get("crops_stdDev"),
        crops_count: dict.get("crops_count"),
        bare_mean: dict.get("bare_mean"),
        bare_min: dict.get("bare_min"),
        bare_max: dict.get("bare_max"),
        bare_stdDev: dict.get("bare_stdDev"),
        bare_count: dict.get("bare_count"),
        built_mean: dict.get("built_mean"),
        built_min: dict.get("built_min"),
        built_max: dict.get("built_max"),
        built_stdDev: dict.get("built_stdDev"),
        built_count: dict.get("built_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const observed = numberOrNull(p.observed);
      const opts = {
        expectedObservationCount: 3,
        expectedPixelCount: numberOrNull(p.expected_pixels),
      };
      if (include("dynamic_tree_probability")) rows.push(snapshot(target, "dynamic_tree_probability", p.date, p, "trees", observed, opts));
      if (include("dynamic_crop_probability")) rows.push(snapshot(target, "dynamic_crop_probability", p.date, p, "crops", observed, opts));
      if (include("dynamic_bare_probability")) rows.push(snapshot(target, "dynamic_bare_probability", p.date, p, "bare", observed, opts));
      if (include("dynamic_built_probability")) rows.push(snapshot(target, "dynamic_built_probability", p.date, p, "built", observed, opts));
    }
  }

  if (["hls_kndvi", "hls_ndmi", "hls_nbr", "hls_clear_observations"].some(include)) {
    const expectedPixels = aoi.area(1).divide(SCALE_HLS * SCALE_HLS);
    const features = monthRange(start, end).map((m) => {
      const col = hlsCollection(aoi, m.startDate, m.endDate);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          emptyImage(["hls_kndvi", "hls_ndmi", "hls_nbr", "hls_clear_observations"]),
          ee.ImageCollection(col.map(withHlsIndices))
            .mean()
            .select(["hls_kndvi", "hls_ndmi", "hls_nbr"])
            .addBands(ee.Image.constant(col.size()).rename("hls_clear_observations")),
        ),
      );
      const dict = imageStats(img, aoi, SCALE_HLS);
      return ee.Feature(null, {
        date: m.startDate,
        observed: col.size(),
        expected_pixels: expectedPixels,
        hls_kndvi_mean: dict.get("hls_kndvi_mean"),
        hls_kndvi_min: dict.get("hls_kndvi_min"),
        hls_kndvi_max: dict.get("hls_kndvi_max"),
        hls_kndvi_stdDev: dict.get("hls_kndvi_stdDev"),
        hls_kndvi_count: dict.get("hls_kndvi_count"),
        hls_ndmi_mean: dict.get("hls_ndmi_mean"),
        hls_ndmi_min: dict.get("hls_ndmi_min"),
        hls_ndmi_max: dict.get("hls_ndmi_max"),
        hls_ndmi_stdDev: dict.get("hls_ndmi_stdDev"),
        hls_ndmi_count: dict.get("hls_ndmi_count"),
        hls_nbr_mean: dict.get("hls_nbr_mean"),
        hls_nbr_min: dict.get("hls_nbr_min"),
        hls_nbr_max: dict.get("hls_nbr_max"),
        hls_nbr_stdDev: dict.get("hls_nbr_stdDev"),
        hls_nbr_count: dict.get("hls_nbr_count"),
        hls_clear_observations_mean: dict.get("hls_clear_observations_mean"),
        hls_clear_observations_min: dict.get("hls_clear_observations_min"),
        hls_clear_observations_max: dict.get("hls_clear_observations_max"),
        hls_clear_observations_stdDev: dict.get("hls_clear_observations_stdDev"),
        hls_clear_observations_count: dict.get("hls_clear_observations_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const observed = numberOrNull(p.observed);
      const opts = {
        expectedObservationCount: 6,
        expectedPixelCount: numberOrNull(p.expected_pixels),
      };
      if (include("hls_kndvi")) rows.push(snapshot(target, "hls_kndvi", p.date, p, "hls_kndvi", observed, opts));
      if (include("hls_ndmi")) rows.push(snapshot(target, "hls_ndmi", p.date, p, "hls_ndmi", observed, opts));
      if (include("hls_nbr")) rows.push(snapshot(target, "hls_nbr", p.date, p, "hls_nbr", observed, opts));
      if (include("hls_clear_observations")) rows.push(snapshot(target, "hls_clear_observations", p.date, p, "hls_clear_observations", observed, opts));
    }
  }

  if (["radar_surface", "radar_structure", "radar_rvi", "radar_dprvi", "radar_cross_ratio"].some(include)) {
    const expectedPixels = aoi.area(1).divide(SCALE_S1 * SCALE_S1);
    const features = monthRange(start, end).map((m) => {
      const col = s1Collection(aoi, m.startDate, m.endDate);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          emptyImage(["VV", "VH", "rvi", "dprvi", "cross_ratio"]),
          ee.ImageCollection(col.map(withS1Indices)).mean().select(["VV", "VH", "rvi", "dprvi", "cross_ratio"]),
        ),
      );
      const dict = imageStats(img, aoi, SCALE_S1);
      return ee.Feature(null, {
        date: m.startDate,
        observed: col.size(),
        expected_pixels: expectedPixels,
        VV_mean: dict.get("VV_mean"),
        VV_min: dict.get("VV_min"),
        VV_max: dict.get("VV_max"),
        VV_stdDev: dict.get("VV_stdDev"),
        VV_count: dict.get("VV_count"),
        VH_mean: dict.get("VH_mean"),
        VH_min: dict.get("VH_min"),
        VH_max: dict.get("VH_max"),
        VH_stdDev: dict.get("VH_stdDev"),
        VH_count: dict.get("VH_count"),
        rvi_mean: dict.get("rvi_mean"),
        rvi_min: dict.get("rvi_min"),
        rvi_max: dict.get("rvi_max"),
        rvi_stdDev: dict.get("rvi_stdDev"),
        rvi_count: dict.get("rvi_count"),
        dprvi_mean: dict.get("dprvi_mean"),
        dprvi_min: dict.get("dprvi_min"),
        dprvi_max: dict.get("dprvi_max"),
        dprvi_stdDev: dict.get("dprvi_stdDev"),
        dprvi_count: dict.get("dprvi_count"),
        cross_ratio_mean: dict.get("cross_ratio_mean"),
        cross_ratio_min: dict.get("cross_ratio_min"),
        cross_ratio_max: dict.get("cross_ratio_max"),
        cross_ratio_stdDev: dict.get("cross_ratio_stdDev"),
        cross_ratio_count: dict.get("cross_ratio_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const observed = numberOrNull(p.observed);
      const expectedPixelCount = numberOrNull(p.expected_pixels);
      const opts = { expectedObservationCount: 3, expectedPixelCount };
      const radarQualityRows: SnapshotRow[] = [];
      if (include("radar_surface")) radarQualityRows.push(snapshot(target, "radar_surface", p.date, p, "VV", observed, opts));
      if (include("radar_structure")) radarQualityRows.push(snapshot(target, "radar_structure", p.date, p, "VH", observed, opts));
      if (include("radar_rvi")) radarQualityRows.push(snapshot(target, "radar_rvi", p.date, p, "rvi", observed, opts));
      if (include("radar_dprvi")) radarQualityRows.push(snapshot(target, "radar_dprvi", p.date, p, "dprvi", observed, opts));
      if (include("radar_cross_ratio")) radarQualityRows.push(snapshot(target, "radar_cross_ratio", p.date, p, "cross_ratio", observed, opts));
      rows.push(...radarQualityRows);
      radarIndexRows.push({
        aoi_id: target.aoi_id,
        period_month: p.date,
        sigma_vv_db: numberOrNull(p.VV_mean),
        sigma_vh_db: numberOrNull(p.VH_mean),
        rvi: numberOrNull(p.rvi_mean),
        dprvi: numberOrNull(p.dprvi_mean),
        cross_ratio: numberOrNull(p.cross_ratio_mean),
        observations_n: observed == null ? null : Math.round(observed),
        quality: meanNonNull(radarQualityRows.map((row) => row.quality)),
      });
    }
  }

  const airConfigs: Record<string, { collection: string; band: string; scale: number }> = {
    pollution_no2: {
      collection: "COPERNICUS/S5P/OFFL/L3_NO2",
      band: "tropospheric_NO2_column_number_density",
      scale: 1000,
    },
    pollution_co: {
      collection: "COPERNICUS/S5P/OFFL/L3_CO",
      band: "CO_column_number_density",
      scale: 1000,
    },
    haze_aerosol: {
      collection: "COPERNICUS/S5P/OFFL/L3_AER_AI",
      band: "absorbing_aerosol_index",
      scale: 1000,
    },
  };
  for (const [key, cfg] of Object.entries(airConfigs)) {
    if (!include(key)) continue;
    const wideAoi = aoi.buffer(5000);
    const expectedPixels = wideAoi.area(1).divide(cfg.scale * cfg.scale);
    const features = monthRange(start, end).map((m) => {
      const col = ee.ImageCollection(cfg.collection).filterBounds(wideAoi).filterDate(m.startDate, m.endDate).select(cfg.band);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          ee.Image(0).rename("value").updateMask(ee.Image(0)),
          col.mean().rename("value"),
        ),
      );
      const dict = imageStats(img, wideAoi, cfg.scale);
      return ee.Feature(null, {
        date: m.startDate,
        observed: col.size(),
        expected_pixels: expectedPixels,
        value_mean: dict.get("value_mean"),
        value_min: dict.get("value_min"),
        value_max: dict.get("value_max"),
        value_stdDev: dict.get("value_stdDev"),
        value_count: dict.get("value_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      rows.push(snapshot(target, key, p.date, p, "value", numberOrNull(p.observed), {
        expectedObservationCount: 10,
        expectedPixelCount: numberOrNull(p.expected_pixels),
      }));
    }
  }

  if (["rainfall", "ground_heat", "air_temp", "soil_moisture", "landsat_surface_temp"].some(include)) {
    const wideAoi = aoi.buffer(5000);
    const expectedPixels = wideAoi.area(1).divide(5000 * 5000);
    const expectedLandsatPixels = wideAoi.area(1).divide(SCALE_LANDSAT_ST * SCALE_LANDSAT_ST);
    const features = monthRange(start, end).map((m) => {
      const rain = ee.ImageCollection("UCSB-CHG/CHIRPS/DAILY").filterDate(m.startDate, m.endDate).select("precipitation").sum().rename("rainfall");
      const lstCol = ee.ImageCollection("MODIS/061/MOD11A2").filterDate(m.startDate, m.endDate).select("LST_Day_1km");
      const lst = ee.Image(
        ee.Algorithms.If(
          lstCol.size().eq(0),
          ee.Image(0).rename("ground_heat").updateMask(ee.Image(0)),
          lstCol.mean().multiply(0.02).subtract(273.15).rename("ground_heat"),
        ),
      );
      const era5Col = ee.ImageCollection("ECMWF/ERA5_LAND/MONTHLY_AGGR").filterDate(m.startDate, m.endDate);
      const era5 = ee.Image(ee.Algorithms.If(era5Col.size().eq(0), emptyImage(["temperature_2m", "volumetric_soil_water_layer_1"]), era5Col.first()));
      const airTemp = era5.select("temperature_2m").subtract(273.15).rename("air_temp");
      const soil = era5.select("volumetric_soil_water_layer_1").rename("soil_moisture");
      const landsatCol = landsatSurfaceTempCollection(wideAoi, m.startDate, m.endDate);
      const landsatLst = ee.Image(
        ee.Algorithms.If(
          landsatCol.size().eq(0),
          emptyImage(["landsat_surface_temp"]),
          landsatCol.mean().select("landsat_surface_temp"),
        ),
      );
      const img = ee.Image.cat([rain, lst, airTemp, soil, landsatLst]);
      const dict = imageStats(img, wideAoi, 5000);
      const lstDict = imageStats(landsatLst, wideAoi, SCALE_LANDSAT_ST);
      return ee.Feature(null, {
        date: m.startDate,
        expected_pixels: expectedPixels,
        landsat_expected_pixels: expectedLandsatPixels,
        landsat_observed: landsatCol.size(),
        rainfall_mean: dict.get("rainfall_mean"),
        rainfall_min: dict.get("rainfall_min"),
        rainfall_max: dict.get("rainfall_max"),
        rainfall_stdDev: dict.get("rainfall_stdDev"),
        rainfall_count: dict.get("rainfall_count"),
        ground_heat_mean: dict.get("ground_heat_mean"),
        ground_heat_min: dict.get("ground_heat_min"),
        ground_heat_max: dict.get("ground_heat_max"),
        ground_heat_stdDev: dict.get("ground_heat_stdDev"),
        ground_heat_count: dict.get("ground_heat_count"),
        air_temp_mean: dict.get("air_temp_mean"),
        air_temp_min: dict.get("air_temp_min"),
        air_temp_max: dict.get("air_temp_max"),
        air_temp_stdDev: dict.get("air_temp_stdDev"),
        air_temp_count: dict.get("air_temp_count"),
        soil_moisture_mean: dict.get("soil_moisture_mean"),
        soil_moisture_min: dict.get("soil_moisture_min"),
        soil_moisture_max: dict.get("soil_moisture_max"),
        soil_moisture_stdDev: dict.get("soil_moisture_stdDev"),
        soil_moisture_count: dict.get("soil_moisture_count"),
        landsat_surface_temp_mean: lstDict.get("landsat_surface_temp_mean"),
        landsat_surface_temp_min: lstDict.get("landsat_surface_temp_min"),
        landsat_surface_temp_max: lstDict.get("landsat_surface_temp_max"),
        landsat_surface_temp_stdDev: lstDict.get("landsat_surface_temp_stdDev"),
        landsat_surface_temp_count: lstDict.get("landsat_surface_temp_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const opts = { expectedPixelCount: numberOrNull(p.expected_pixels) };
      if (include("rainfall")) rows.push(snapshot(target, "rainfall", p.date, p, "rainfall", null, opts));
      if (include("ground_heat")) rows.push(snapshot(target, "ground_heat", p.date, p, "ground_heat", null, opts));
      if (include("air_temp")) rows.push(snapshot(target, "air_temp", p.date, p, "air_temp", null, opts));
      if (include("soil_moisture")) rows.push(snapshot(target, "soil_moisture", p.date, p, "soil_moisture", null, opts));
      if (include("landsat_surface_temp")) {
        rows.push(snapshot(target, "landsat_surface_temp", p.date, p, "landsat_surface_temp", numberOrNull(p.landsat_observed), {
          expectedObservationCount: 2,
          expectedPixelCount: numberOrNull(p.landsat_expected_pixels),
        }));
      }
    }
  }

  if (includeFireActivity) {
    const wideAoi = aoi.buffer(5000);
    const endYear = new Date().getUTCFullYear();
    const firstViirsYear = 2023;
    const features = Array.from({ length: endYear - firstViirsYear + 1 }, (_, i) => firstViirsYear + i).map((year) => {
      const col = ee.ImageCollection("NASA/LANCE/SNPP_VIIRS/C2")
        .filterDate(`${year}-01-01`, `${year + 1}-01-01`)
        .select("confidence");
      const count = col
        .map((img: any) => img.gte(1).selfMask())
        .sum()
        .reduceRegion({
          reducer: ee.Reducer.sum(),
          geometry: wideAoi,
          scale: 375,
          maxPixels: 1e9,
          bestEffort: true,
        })
        .get("confidence");
      return ee.Feature(null, { date: `${year}-01-01`, count });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      rows.push({
        aoi_id: target.aoi_id,
        metric_key: "fire_activity",
        period_month: p.date,
        mean: numberOrNull(p.count) ?? 0,
        observed_image_count: null,
        expected_observation_count: null,
        temporal_completeness: 1,
        spatial_coverage: null,
        sensor_agreement: null,
        counterfactual_stability: null,
        quality_components: {
          temporal_completeness: 1,
          spatial_coverage: null,
          sensor_agreement: null,
          counterfactual_stability: null,
        },
        quality: 1,
      });
    }
  }

  if (includePalsar) {
    const firstYear = Math.max(2020, new Date(start).getUTCFullYear());
    const endYear = new Date().getUTCFullYear();
    const expectedPixels = aoi.area(1).divide(25 * 25);
    const features = Array.from({ length: Math.max(0, endYear - firstYear + 1) }, (_, i) => firstYear + i).map((year) => {
      const col = ee.ImageCollection("JAXA/ALOS/PALSAR/YEARLY/SAR")
        .filterDate(`${year}-01-01`, `${year + 1}-01-01`)
        .filterBounds(aoi);
      const img = ee.Image(
        ee.Algorithms.If(
          col.size().eq(0),
          emptyImage(["HH", "HV"]),
          ee.Image(col.mosaic())
            .select(["HH", "HV"])
            .pow(2)
            .log10()
            .multiply(10)
            .subtract(83)
            .rename(["HH", "HV"]),
        ),
      );
      const dict = imageStats(img, aoi, 25);
      return ee.Feature(null, {
        date: `${year}-01-01`,
        year,
        observed: col.size(),
        expected_pixels: expectedPixels,
        HH_mean: dict.get("HH_mean"),
        HH_min: dict.get("HH_min"),
        HH_max: dict.get("HH_max"),
        HH_stdDev: dict.get("HH_stdDev"),
        HH_count: dict.get("HH_count"),
        HV_mean: dict.get("HV_mean"),
        HV_min: dict.get("HV_min"),
        HV_max: dict.get("HV_max"),
        HV_stdDev: dict.get("HV_stdDev"),
        HV_count: dict.get("HV_count"),
      });
    });
    const result = await evaluate<any>(ee.FeatureCollection(features));
    for (const f of result?.features ?? []) {
      const p = f.properties ?? {};
      const row = snapshot(target, "palsar2_hv", p.date, p, "HV", numberOrNull(p.observed), {
        expectedObservationCount: 1,
        expectedPixelCount: numberOrNull(p.expected_pixels),
      });
      rows.push(row);
      radarIndexRows.push({
        aoi_id: target.aoi_id,
        period_month: p.date,
        palsar2_hh_db: numberOrNull(p.HH_mean),
        palsar2_hv_db: numberOrNull(p.HV_mean),
        palsar2_year: Number(p.year),
        observations_n: numberOrNull(p.observed),
        quality: row.quality,
      });
    }
  }

  attachOpticalRadarAgreement(rows);

  if (include("ai_confidence")) {
    const rowsByMonth = new Map<string, SnapshotRow[]>();
    for (const row of rows) {
      if (row.metric_key === "ai_confidence") continue;
      rowsByMonth.set(row.period_month, [...(rowsByMonth.get(row.period_month) ?? []), row]);
    }
    for (const [month, monthRows] of rowsByMonth) {
      const temporalCompleteness = meanNonNull(monthRows.map((row) => row.temporal_completeness));
      const spatialCoverage = meanNonNull(monthRows.map((row) => row.spatial_coverage));
      const sensorAgreement = meanNonNull(monthRows.map((row) => row.sensor_agreement));
      const counterfactualStability = meanNonNull(monthRows.map((row) => row.counterfactual_stability));
      const confidence = meanNonNull([
        temporalCompleteness,
        spatialCoverage,
        sensorAgreement,
        counterfactualStability,
      ]);
      const row: SnapshotRow = {
        aoi_id: target.aoi_id,
        metric_key: "ai_confidence",
        period_month: month,
        mean: confidence,
        observed_image_count: Math.round(meanNonNull(monthRows.map((item) => item.observed_image_count)) ?? 0),
        expected_observation_count: Math.round(meanNonNull(monthRows.map((item) => item.expected_observation_count)) ?? 0),
        temporal_completeness: temporalCompleteness,
        spatial_coverage: spatialCoverage,
        sensor_agreement: sensorAgreement,
        counterfactual_stability: counterfactualStability,
        quality_components: {
          temporal_completeness: temporalCompleteness,
          spatial_coverage: spatialCoverage,
          sensor_agreement: sensorAgreement,
          counterfactual_stability: counterfactualStability,
        },
        quality: confidence,
      };
      rows.push(row);
    }
  }

  if (radarIndexRows.length) {
    await upsertRadarIndices(radarIndexRows);
  }

  return rows;
}

export async function renderMapFrames(target: ProcessingTarget, start: string, end: string, metricKey?: string | null) {
  await initializeEarthEngine();
  const aoi = eeAoi(target);
  const metrics = (metricKey ? [metricKey] : MAP_METRICS).filter((key) => METRIC_VIS[key]);
  const bounds = target.bounds ?? boundsFromGeometry(target.geometry);
  const written = [];

  for (const metric of metrics) {
    const vis = METRIC_VIS[metric];
    for (const m of monthRange(start, end)) {
      let img: any;
      if (metric === "radar_structure") {
        const col = s1Collection(aoi, m.startDate, m.endDate);
        img = ee.Image(ee.Algorithms.If(col.size().eq(0), emptyImage(["VH"]), col.select("VH").mean()));
      } else {
        const col = s2Collection(aoi, m.startDate, m.endDate);
        img = ee.Image(
          ee.Algorithms.If(
            col.size().eq(0),
            emptyImage(["kndvi", "ndvi", "evi", "ndre", "ndmi", "msavi2", "nbr"]),
            ee.ImageCollection(col.map(withS2Indices)).mean().select(["kndvi", "ndvi", "evi", "ndre", "ndmi", "msavi2", "nbr"]),
          ),
        ).select(vis.band);
      }

      const visual = img.visualize({ min: vis.min, max: vis.max, palette: vis.palette }).clip(aoi);
      const thumbUrl = await getThumbURL(visual, {
        region: aoi.bounds(),
        dimensions: 512,
        format: "png",
      });
      const png = new Uint8Array(await (await fetch(thumbUrl)).arrayBuffer());
      const storage_path = `${target.aoi_slug}/${metric}/${yyyyMm(m.startDate)}.png`;
      const { error: uploadError } = await supabaseAdmin.storage.from("map-frames").upload(storage_path, png, {
        contentType: "image/png",
        upsert: true,
      });
      if (uploadError) throw uploadError;
      const public_url = `${projectPublicUrl()}/storage/v1/object/public/map-frames/${storage_path}`;
      const row = {
        aoi_id: target.aoi_id,
        metric_key: metric,
        period_month: m.startDate,
        storage_path,
        public_url,
        bounds,
        width_px: 512,
        height_px: 512,
        legend: { min: vis.min, max: vis.max, palette: vis.palette },
      };
      const { error } = await supabaseAdmin.from("map_frames").upsert(row, { onConflict: "aoi_id,metric_key,period_month" });
      if (error) throw error;
      written.push(row);
    }
  }
  return written;
}

const WORLDCOVER_CLASSES: Record<number, { label: string; color: string }> = {
  10: { label: "Tree cover", color: "#006400" },
  20: { label: "Shrubland", color: "#ffbb22" },
  30: { label: "Grassland", color: "#ffff4c" },
  40: { label: "Cropland", color: "#f096ff" },
  50: { label: "Built-up", color: "#fa0000" },
  60: { label: "Bare / sparse", color: "#b4b4b4" },
  70: { label: "Snow / ice", color: "#f0f0f0" },
  80: { label: "Permanent water", color: "#0064c8" },
  90: { label: "Herbaceous wetland", color: "#0096a0" },
  95: { label: "Mangroves", color: "#00cf75" },
  100: { label: "Moss / lichen", color: "#fae6a0" },
};

async function upsertChmSnapshots(target: ProcessingTarget, aoi: any) {
  try {
    const chmFeature = (source: string, image: any, scale: number) => {
      const height = image.select(0).rename("height").updateMask(image.select(0).gte(0));
      const stats = height.reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.percentile([90]), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.count(), sharedInputs: true }),
        geometry: aoi,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      });
      const areaAbove3m = height
        .gt(3)
        .multiply(ee.Image.pixelArea().divide(10000))
        .rename("area")
        .reduceRegion({
          reducer: ee.Reducer.sum(),
          geometry: aoi,
          scale,
          maxPixels: 1e9,
          bestEffort: true,
        })
        .get("area");

      return ee.Feature(null, {
        source,
        mean_height_m: stats.get("height_mean"),
        p90_height_m: stats.get("height_p90"),
        pixel_count: stats.get("height_count"),
        area_above_3m_ha: areaAbove3m,
      });
    };

    const meta = ee.ImageCollection("projects/sat-io/open-datasets/facebook/meta-canopy-height")
      .mosaic()
      .select(0)
      .rename("height");
    const lang = ee.Image("users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1").rename("height");
    const langSd = ee.Image("users/nlang/ETH_GlobalCanopyHeightSD_2020_10m_v1").rename("height_sd");
    const langSdStats = langSd.reduceRegion({
      reducer: ee.Reducer.mean(),
      geometry: aoi,
      scale: 10,
      maxPixels: 1e9,
      bestEffort: true,
    });

    const result = await evaluate<any>(
      ee.Dictionary({
        rows: ee.FeatureCollection([
          chmFeature("Meta_WRI_2024", meta, 1),
          chmFeature("Lang_2023", lang, 10),
        ]),
        lang_sd: langSdStats.get("height_sd"),
      }),
    );

    const rows = ((result?.rows?.features ?? []) as any[]).map((feature) => {
      const props = feature.properties ?? {};
      const source = String(props.source);
      const pixelCount = numberOrNull(props.pixel_count);
      return {
        aoi_id: target.aoi_id,
        period_date: "2020-01-01",
        source,
        mean_height_m: numberOrNull(props.mean_height_m),
        p90_height_m: numberOrNull(props.p90_height_m),
        area_above_3m_ha: numberOrNull(props.area_above_3m_ha),
        height_se_m: source === "Lang_2023" ? numberOrNull(result?.lang_sd) : null,
        coverage_fraction: pixelCount != null && pixelCount > 0 ? 1 : 0,
      };
    });

    if (rows.length) {
      await supabaseAdmin
        .from("chm_snapshots")
        .upsert(rows, { onConflict: "aoi_id,period_date,source" })
        .throwOnError();
    }
  } catch (error) {
    console.warn("[context] CHM snapshot skipped", error);
  }
}

function candidatePoint(lat: number, lon: number, bearingDegrees: number, distanceKm: number) {
  const radiusKm = 6371;
  const bearing = bearingDegrees * Math.PI / 180;
  const lat1 = lat * Math.PI / 180;
  const lon1 = lon * Math.PI / 180;
  const angularDistance = distanceKm / radiusKm;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
      Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return {
    lat: lat2 * 180 / Math.PI,
    lon: ((lon2 * 180 / Math.PI + 540) % 360) - 180,
  };
}

function scoreCandidate(
  targetValues: Record<string, number | null>,
  candidateValues: Record<string, number | null>,
  distanceKm: number,
) {
  const weightedDiffs = [
    ["baseline_kndvi", 3],
    ["dynamic_trees", 2],
    ["dynamic_crops", 2],
    ["dynamic_bare", 1],
    ["dynamic_built", 2],
    ["hls_ndmi", 1],
    ["elevation_m", 1 / 1000],
    ["slope_deg", 1 / 30],
  ].map(([key, weight]) => {
    const target = targetValues[String(key)];
    const candidate = candidateValues[String(key)];
    if (target == null || candidate == null) return null;
    return Math.abs(target - candidate) * Number(weight);
  });
  const distancePenalty = distanceKm / 50;
  const totalPenalty = (meanNonNull(weightedDiffs) ?? 1) + distancePenalty;
  return clamp01(1 / (1 + totalPenalty));
}

async function upsertAoiCovariatesAndControls(
  target: ProcessingTarget,
  aoi: any,
  baselineKndvi: number | null,
) {
  try {
    const wideAoi = aoi.buffer(15000);
    const year = new Date().getUTCFullYear();
    const start = `${Math.max(2021, year - 1)}-01-01`;
    const end = new Date().toISOString().slice(0, 10);

    const dwCol = dynamicWorldCollection(wideAoi, start, end);
    const dwImg = ee.Image(
      ee.Algorithms.If(
        dwCol.size().eq(0),
        emptyImage(["trees", "crops", "bare", "built"]),
        dwCol.mean().select(["trees", "crops", "bare", "built"]),
      ),
    ).rename(["dynamic_trees", "dynamic_crops", "dynamic_bare", "dynamic_built"]);

    const hlsCol = hlsCollection(wideAoi, start, end);
    const hlsImg = ee.Image(
      ee.Algorithms.If(
        hlsCol.size().eq(0),
        emptyImage(["hls_kndvi", "hls_ndmi", "hls_nbr"]),
        ee.ImageCollection(hlsCol.map(withHlsIndices)).mean().select(["hls_kndvi", "hls_ndmi", "hls_nbr"]),
      ),
    );

    const landsatCol = landsatSurfaceTempCollection(wideAoi, start, end);
    const landsatImg = ee.Image(
      ee.Algorithms.If(
        landsatCol.size().eq(0),
        emptyImage(["landsat_surface_temp"]),
        landsatCol.mean().select("landsat_surface_temp"),
      ),
    );

    const baselineCol = s2Collection(wideAoi, "2020-01-01", "2022-01-01").map(withS2Indices);
    const baselineImg = ee.Image(
      ee.Algorithms.If(
        baselineCol.size().eq(0),
        emptyImage(["baseline_kndvi"]),
        baselineCol.mean().select("kndvi").rename("baseline_kndvi"),
      ),
    );
    const elevation = ee.Image("NASA/NASADEM_HGT/001").select("elevation").rename("elevation_m");
    const slope = ee.Terrain.slope(elevation).rename("slope_deg");
    const covariateImage = ee.Image.cat([baselineImg, dwImg, hlsImg, landsatImg, elevation, slope]);

    const targetStats = covariateImage.reduceRegion({
      reducer: ee.Reducer.mean(),
      geometry: aoi,
      scale: SCALE_HLS,
      maxPixels: 1e9,
      bestEffort: true,
    });
    const targetStd = covariateImage.reduceRegion({
      reducer: ee.Reducer.stdDev(),
      geometry: aoi,
      scale: SCALE_HLS,
      maxPixels: 1e9,
      bestEffort: true,
    });

    const result = await evaluate<any>(ee.Dictionary({
      center: aoi.centroid(1).coordinates(),
      stats: targetStats,
      std: targetStd,
      dwCount: dwCol.size(),
      hlsCount: hlsCol.size(),
      landsatCount: landsatCol.size(),
    }));

    const stats = (result?.stats ?? {}) as Record<string, unknown>;
    const std = (result?.std ?? {}) as Record<string, unknown>;
    const dataGaps: string[] = [];
    if (!numberOrNull(result?.dwCount)) dataGaps.push("Dynamic World observations unavailable in the current context window.");
    if (!numberOrNull(result?.hlsCount)) dataGaps.push("HLS clear observations unavailable in the current context window.");
    if (!numberOrNull(result?.landsatCount)) dataGaps.push("Landsat surface-temperature observations unavailable in the current context window.");

    const matchingFeatures = {
      baseline_kndvi: numberOrNull(stats.baseline_kndvi) ?? baselineKndvi,
      tree_probability: numberOrNull(stats.dynamic_trees),
      crop_probability: numberOrNull(stats.dynamic_crops),
      bare_probability: numberOrNull(stats.dynamic_bare),
      built_probability: numberOrNull(stats.dynamic_built),
      hls_kndvi: numberOrNull(stats.hls_kndvi),
      hls_ndmi: numberOrNull(stats.hls_ndmi),
      hls_nbr: numberOrNull(stats.hls_nbr),
      landsat_surface_temp_c: numberOrNull(stats.landsat_surface_temp),
      elevation_m: numberOrNull(stats.elevation_m),
      slope_deg: numberOrNull(stats.slope_deg),
    };

    await supabaseAdmin
      .from("aoi_covariates")
      .upsert({
        aoi_id: target.aoi_id,
        computed_at: new Date().toISOString(),
        dynamic_world: {
          tree_probability: numberOrNull(stats.dynamic_trees),
          crop_probability: numberOrNull(stats.dynamic_crops),
          bare_probability: numberOrNull(stats.dynamic_bare),
          built_probability: numberOrNull(stats.dynamic_built),
          observation_count: numberOrNull(result?.dwCount),
          window: { start, end },
        },
        terrain: {
          mean_elevation_m: numberOrNull(stats.elevation_m),
          sd_elevation_m: numberOrNull(std.elevation_m),
          mean_slope_deg: numberOrNull(stats.slope_deg),
          sd_slope_deg: numberOrNull(std.slope_deg),
        },
        hls: {
          kndvi: numberOrNull(stats.hls_kndvi),
          ndmi: numberOrNull(stats.hls_ndmi),
          nbr: numberOrNull(stats.hls_nbr),
          clear_observation_count: numberOrNull(result?.hlsCount),
          window: { start, end },
        },
        landsat: {
          surface_temp_c: numberOrNull(stats.landsat_surface_temp),
          clear_observation_count: numberOrNull(result?.landsatCount),
          window: { start, end },
        },
        matching_features: matchingFeatures,
        data_gaps: dataGaps,
      }, { onConflict: "aoi_id" })
      .throwOnError();

    const center = result?.center as [number, number] | undefined;
    if (!Array.isArray(center) || center.length < 2) return;

    const bufferMeters = Math.max(100, Math.min(1000, target.buffer_meters ?? 500));
    const candidates = [3, 6, 10, 14].flatMap((distanceKm) =>
      [0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => {
        const point = candidatePoint(Number(center[1]), Number(center[0]), bearing, distanceKm);
        return {
          candidate_key: `${distanceKm}km-${bearing}deg`,
          distance_km: distanceKm,
          bearing,
          ...point,
        };
      })
    );

    const candidateFeatures = ee.FeatureCollection(
      candidates.map((candidate) =>
        ee.Feature(ee.Geometry.Point([candidate.lon, candidate.lat]).buffer(bufferMeters), {
          candidate_key: candidate.candidate_key,
          centroid_lat: candidate.lat,
          centroid_lon: candidate.lon,
          distance_km: candidate.distance_km,
          bearing: candidate.bearing,
        })
      ),
    );
    const reducedCandidates = covariateImage.reduceRegions({
      collection: candidateFeatures,
      reducer: ee.Reducer.mean(),
      scale: SCALE_HLS,
      maxPixelsPerRegion: 1e9,
    });
    const controlsResult = await evaluate<any>(reducedCandidates);
    const targetMatchValues: Record<string, number | null> = {
      baseline_kndvi: matchingFeatures.baseline_kndvi,
      dynamic_trees: matchingFeatures.tree_probability,
      dynamic_crops: matchingFeatures.crop_probability,
      dynamic_bare: matchingFeatures.bare_probability,
      dynamic_built: matchingFeatures.built_probability,
      hls_ndmi: matchingFeatures.hls_ndmi,
      elevation_m: matchingFeatures.elevation_m,
      slope_deg: matchingFeatures.slope_deg,
    };
    const ranked = ((controlsResult?.features ?? []) as any[])
      .map((feature) => {
        const props = feature.properties ?? {};
        const candidateValues = {
          baseline_kndvi: numberOrNull(props.baseline_kndvi),
          dynamic_trees: numberOrNull(props.dynamic_trees),
          dynamic_crops: numberOrNull(props.dynamic_crops),
          dynamic_bare: numberOrNull(props.dynamic_bare),
          dynamic_built: numberOrNull(props.dynamic_built),
          hls_ndmi: numberOrNull(props.hls_ndmi),
          elevation_m: numberOrNull(props.elevation_m),
          slope_deg: numberOrNull(props.slope_deg),
        };
        const distanceKm = numberOrNull(props.distance_km) ?? 0;
        return {
          props,
          score: scoreCandidate(targetMatchValues, candidateValues, distanceKm),
          covariates: {
            ...candidateValues,
            hls_kndvi: numberOrNull(props.hls_kndvi),
            hls_nbr: numberOrNull(props.hls_nbr),
            landsat_surface_temp_c: numberOrNull(props.landsat_surface_temp),
          },
        };
      })
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

    const controlRows = ranked.map((item, index) => ({
      aoi_id: target.aoi_id,
      candidate_key: String(item.props.candidate_key),
      generated_at: new Date().toISOString(),
      centroid: {
        lat: numberOrNull(item.props.centroid_lat),
        lon: numberOrNull(item.props.centroid_lon),
      },
      candidate_geometry: null,
      distance_km: numberOrNull(item.props.distance_km),
      match_score: item.score,
      selected: index < 20,
      covariates: item.covariates,
    }));
    if (controlRows.length) {
      await supabaseAdmin
        .from("matched_control_candidates")
        .upsert(controlRows, { onConflict: "aoi_id,candidate_key" })
        .throwOnError();
    }
  } catch (error) {
    console.warn("[context] covariates/control candidates skipped", error);
  }
}

export async function computeContext(target: ProcessingTarget) {
  await initializeEarthEngine();
  const aoi = eeAoi(target);
  const wideAoi = aoi.buffer(5000);

  const gediL4b = ee.Image("LARSE/GEDI/GEDI04_B_002");
  const gediL4bMasked = gediL4b.updateMask(gediL4b.select("MU").gt(0));
  const gediL4bStats = gediL4bMasked
    .select(["MU", "SE", "NS"])
    .reduceRegion({ reducer: ee.Reducer.mean(), geometry: aoi, scale: 1000, maxPixels: 1e9, bestEffort: true });
  const ornlCarbon = ee.ImageCollection("NASA/ORNL/biomass_carbon_density/v1").first().select("agb");
  const ornlMean = ornlCarbon.reduceRegion({ reducer: ee.Reducer.mean(), geometry: aoi, scale: 300, maxPixels: 1e9, bestEffort: true });
  const gediCol = ee.ImageCollection("LARSE/GEDI/GEDI04_A_002_MONTHLY").filterBounds(aoi).filterDate("2019-01-01", "2024-01-01").select("agbd");
  const gediMean = gediCol.mean().reduceRegion({ reducer: ee.Reducer.mean(), geometry: aoi, scale: 25, maxPixels: 1e9, bestEffort: true });
  const areaHa = aoi.area(1).divide(10000);

  const wc = ee.ImageCollection("ESA/WorldCover/v200").first();
  const wcHist = wc.reduceRegion({ reducer: ee.Reducer.frequencyHistogram(), geometry: aoi, scale: 10, maxPixels: 1e9, bestEffort: true });

  const hansen = ee.Image("UMD/hansen/global_forest_change_2023_v1_11");
  const lossYear = hansen.select("lossyear");
  const lossArea = ee.Image.pixelArea().divide(10000);
  const lossPerYear = ee.FeatureCollection(
    [20, 21, 22, 23].map((yy) => {
      const masked = lossYear.eq(yy).multiply(lossArea);
      const area = masked.reduceRegion({ reducer: ee.Reducer.sum(), geometry: wideAoi, scale: 30, maxPixels: 1e9, bestEffort: true }).get("lossyear");
      return ee.Feature(null, { year: 2000 + yy, areaHa: area });
    }),
  );

  const baselineCol = s2Collection(aoi, "2020-05-01", "2020-10-01").map(withS2Indices);
  const baselineImg = ee.Image(
    ee.Algorithms.If(
      baselineCol.size().eq(0),
      emptyImage(["kndvi", "ndvi"]),
      baselineCol.mean().select(["kndvi", "ndvi"]),
    ),
  );
  const baselineStats = baselineImg.reduceRegion({ reducer: ee.Reducer.mean(), geometry: aoi, scale: 10, maxPixels: 1e9, bestEffort: true });

  const result = await evaluate<any>(
    ee.Dictionary({
      gediL4bMu: gediL4bStats.get("MU"),
      gediL4bSe: gediL4bStats.get("SE"),
      gediL4bNs: gediL4bStats.get("NS"),
      gediL4a: gediMean.get("agbd"),
      ornlCarbon: ornlMean.get("agb"),
      areaHa,
      wcHist: wcHist.get("Map"),
      baselineNdvi: baselineStats.get("ndvi"),
      baselineKndvi: baselineStats.get("kndvi"),
    }),
  );
  const lossResult = await evaluate<any>(lossPerYear);

  const gediL4bVal = numberOrNull(result?.gediL4bMu);
  const gediL4bSe = numberOrNull(result?.gediL4bSe);
  const gediL4bNs = numberOrNull(result?.gediL4bNs);
  const gediL4aVal = numberOrNull(result?.gediL4a);
  const ornlCarbonVal = numberOrNull(result?.ornlCarbon);
  const areaH = numberOrNull(result?.areaHa) ?? 0;
  let agbMgPerHa: number | null = null;
  let agbSeMgPerHa: number | null = null;
  let source = "unavailable";
  let methodNote = "No biomass estimate available.";
  if (gediL4bVal != null && gediL4bVal > 0) {
    agbMgPerHa = gediL4bVal;
    agbSeMgPerHa = gediL4bSe;
    source = "GEDI L4B v2 gridded AGBD";
    methodNote = [
      "GEDI L4B 1 km gridded mean AGBD is the primary stock anchor; values are project-context estimates, not direct removals.",
      gediL4bSe != null ? `GEDI standard error is ${gediL4bSe.toFixed(1)} Mg/ha.` : null,
      gediL4aVal != null ? `GEDI L4A monthly footprint mean cross-check is ${gediL4aVal.toFixed(1)} Mg/ha.` : null,
      ornlCarbonVal != null ? `NASA ORNL 2010 above-ground carbon density cross-check is ${ornlCarbonVal.toFixed(1)} Mg C/ha.` : null,
    ].filter(Boolean).join(" ");
  } else if (ornlCarbonVal != null && ornlCarbonVal > 0) {
    agbMgPerHa = ornlCarbonVal / CARBON_FRACTION;
    agbSeMgPerHa = agbMgPerHa * 0.5;
    source = "NASA ORNL Biomass Carbon Density (2010)";
    methodNote = "Fallback: NASA ORNL 2010 above-ground biomass carbon density converted to biomass using carbon fraction 0.47. A conservative 50% AGB uncertainty is used.";
  }

  const rootShoot = biomassRootShootConfig(target);
  const estimate = estimateBiomassCarbon({
    areaHa: areaH,
    agbMgHa: agbMgPerHa ?? 0,
    agbSeMgHa: agbSeMgPerHa,
    rootShoot,
    carbonFraction: CARBON_FRACTION,
    carbonFractionSe: CARBON_FRACTION_SE,
  });
  const totalAgbMg = estimate.totalAgbMg;
  const belowgroundBiomassMg = estimate.belowgroundBiomassMg;
  const totalBiomassMg = estimate.totalBiomassMg;
  const carbonMg = estimate.carbonMg;
  const co2eTonnes = estimate.totalCo2eT;
  const agbSe = agbSeMgPerHa ?? ((agbMgPerHa ?? 0) * 0.5);
  const agbLo95 = Math.max(0, (agbMgPerHa ?? 0) - 1.96 * agbSe);
  const agbHi95 = (agbMgPerHa ?? 0) + 1.96 * agbSe;
  const co2eLo95 = estimate.co2eLo95;
  const co2eHi95 = estimate.co2eHi95;
  const confidence = co2eTonnes > 0 ? clamp01(1 - ((co2eHi95 - co2eLo95) / co2eTonnes)) : null;
  const ipccTier = rootShoot.ipccTierOverride ?? (source.startsWith("GEDI") ? "tier_2" : "tier_1");
  const { error: biomassError } = await supabaseAdmin
    .from("biomass_estimates")
    .upsert({
      aoi_id: target.aoi_id,
      computed_at: new Date().toISOString(),
      area_hectares: areaH,
      agb_mg_per_ha: agbMgPerHa ?? 0,
      agb_se_mg_per_ha: agbSeMgPerHa,
      agb_lo95_mg_per_ha: agbLo95,
      agb_hi95_mg_per_ha: agbHi95,
      total_agb_mg: totalAgbMg,
      belowground_biomass_mg: belowgroundBiomassMg,
      total_biomass_mg: totalBiomassMg,
      carbon_mg: carbonMg,
      co2e_tonnes: co2eTonnes,
      co2e_lo95: co2eLo95,
      co2e_hi95: co2eHi95,
      root_shoot_ratio: rootShoot.ratio,
      carbon_fraction: CARBON_FRACTION,
      confidence,
      ipcc_tier: ipccTier,
      source,
      method_note: [methodNote, rootShoot.methodNote].filter(Boolean).join(" "),
      uncertainty_note:
        `CO2e interval propagates AGB SE, carbon fraction SE ${CARBON_FRACTION_SE}, and root:shoot SE ${rootShoot.se}. ${rootShoot.uncertaintyNote}`,
    }, { onConflict: "aoi_id" });
  if (biomassError) throw biomassError;

  await supabaseAdmin
    .from("uncertainty")
    .upsert({
      aoi_id: target.aoi_id,
      period_month: `${new Date().toISOString().slice(0, 7)}-01`,
      agb_mean: agbMgPerHa ?? 0,
      agb_lo95: agbLo95,
      agb_hi95: agbHi95,
      co2e_mean: co2eTonnes,
      co2e_lo95: co2eLo95,
      co2e_hi95: co2eHi95,
      n_mc_samples: 0,
      components: {
        agb_se_mg_per_ha: agbSeMgPerHa,
        carbon_fraction: CARBON_FRACTION,
        carbon_fraction_se: CARBON_FRACTION_SE,
        root_shoot_ratio: rootShoot.ratio,
        root_shoot_ratio_min: rootShoot.min,
        root_shoot_ratio_max: rootShoot.max,
        root_shoot_ratio_se: rootShoot.se,
        method: "analytic first-order propagation; Monte Carlo table-ready schema is in place",
      },
    }, { onConflict: "aoi_id,period_month" })
    .throwOnError();

  if (gediL4bVal != null || gediL4bSe != null || gediL4bNs != null) {
    await supabaseAdmin
      .from("gedi_l4b_footprint")
      .upsert({
        aoi_id: target.aoi_id,
        cell_id: `${target.aoi_slug}:zonal_mean`,
        observation_date_range: "[2019-04-18,2021-08-05)",
        agbd: gediL4bVal,
        agbd_se: gediL4bSe,
        n_shots: gediL4bNs == null ? null : Math.round(gediL4bNs),
        grid_cell: { note: "AOI zonal mean over intersecting GEDI L4B 1 km cell(s)" },
      }, { onConflict: "aoi_id,cell_id" })
      .throwOnError();
  }

  const wcRaw = (result?.wcHist ?? {}) as Record<string, number>;
  const total = Object.values(wcRaw).reduce((sum, value) => sum + Number(value ?? 0), 0) || 1;
  const classes = Object.entries(wcRaw)
    .map(([code, count]) => {
      const numericCode = Number(code);
      return {
        code: numericCode,
        label: WORLDCOVER_CLASSES[numericCode]?.label ?? `Class ${numericCode}`,
        percent: (Number(count) / total) * 100,
        color: WORLDCOVER_CLASSES[numericCode]?.color ?? "#999999",
      };
    })
    .sort((a, b) => b.percent - a.percent);

  const { error: landError } = await supabaseAdmin
    .from("land_cover")
    .upsert({
      aoi_id: target.aoi_id,
      computed_at: new Date().toISOString(),
      dominant_label: classes[0]?.label ?? null,
      classes,
      baseline_ndvi_2020: numberOrNull(result?.baselineNdvi),
      baseline_kndvi_2020: numberOrNull(result?.baselineKndvi),
      harmonic_baseline: {
        status: "pending",
        note: "Monthly kNDVI API now returns phenology anomalies; full two-harmonic model is reserved for the benchmark/control job.",
      },
    }, { onConflict: "aoi_id" });
  if (landError) throw landError;

  const lossRows = ((lossResult?.features ?? []) as any[]).map((f) => ({
    aoi_id: target.aoi_id,
    year: Number(f.properties.year),
    area_hectares: numberOrNull(f.properties.areaHa) ?? 0,
    buffer_km: 5,
  }));
  if (lossRows.length) {
    const { error } = await supabaseAdmin.from("forest_loss").upsert(lossRows, { onConflict: "aoi_id,year" });
    if (error) throw error;
  }

  await upsertChmSnapshots(target, aoi);
  await upsertAoiCovariatesAndControls(target, aoi, numberOrNull(result?.baselineKndvi));

  return { biomass: { areaH, agbMgPerHa, totalAgbMg, carbonMg, co2eTonnes }, landCover: classes, forestLoss: lossRows };
}

export async function upsertSnapshots(rows: SnapshotRow[]) {
  if (!rows.length) return { count: 0 };
  const { error } = await supabaseAdmin.from("metric_snapshots").upsert(rows, {
    onConflict: "aoi_id,metric_key,period_month",
  });
  if (error) throw error;
  return { count: rows.length };
}

async function upsertRadarIndices(rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const byMonth = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = `${row.aoi_id}:${row.period_month}`;
    byMonth.set(key, { ...(byMonth.get(key) ?? {}), ...row });
  }
  const { error } = await supabaseAdmin.from("radar_indices").upsert([...byMonth.values()], {
    onConflict: "aoi_id,period_month",
  });
  if (error) throw error;
}

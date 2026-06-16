import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import {
  biomassRootShootConfig,
  CARBON_FRACTION,
  estimateBiomassCarbon,
} from "../_shared/biomass-model.ts";

const NO_STORE = { "Cache-Control": "no-store" };
const SHORT_CACHE = { "Cache-Control": "public, max-age=60, s-maxage=900, stale-while-revalidate=3600" };

type JsonRecord = Record<string, unknown>;

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: Array<number | null | undefined>) {
  const clean = values.filter((value): value is number => value != null && Number.isFinite(value));
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : null;
}

function confidenceLevel(score: number | null): "low" | "medium" | "high" {
  if (score == null || score < 0.45) return "low";
  if (score < 0.72) return "medium";
  return "high";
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
    throw new Error("siteId, slug, or aoi_id is required");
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

function latestByMetric(rows: any[]) {
  const out: Record<string, JsonRecord> = {};
  for (const row of rows) {
    if (!out[row.metric_key]) out[row.metric_key] = row;
  }
  return out;
}

async function sourceSnapshot(aoi: any) {
  const metricKeys = [
    "greenness",
    "ndvi_reference",
    "soil_adjusted_greenness",
    "burn_severity",
    "radar_dprvi",
    "radar_cross_ratio",
    "palsar2_hv",
    "rainfall",
    "fire_activity",
    "dynamic_tree_probability",
    "dynamic_crop_probability",
    "dynamic_bare_probability",
    "dynamic_built_probability",
    "hls_kndvi",
    "hls_ndmi",
    "hls_nbr",
    "landsat_surface_temp",
    "ai_confidence",
  ];
  const { data: snapshots, error: snapshotsError } = await supabaseAdmin
    .from("metric_snapshots")
    .select("metric_key, period_month, mean, quality")
    .eq("aoi_id", aoi.id)
    .in("metric_key", metricKeys)
    .order("period_month", { ascending: false });
  if (snapshotsError) throw snapshotsError;

  const { data: biomass, error: biomassError } = await supabaseAdmin
    .from("biomass_estimates")
    .select("*")
    .eq("aoi_id", aoi.id)
    .maybeSingle();
  if (biomassError) throw biomassError;

  const { data: land, error: landError } = await supabaseAdmin
    .from("land_cover")
    .select("dominant_label, baseline_kndvi_2020, baseline_ndvi_2020, harmonic_baseline")
    .eq("aoi_id", aoi.id)
    .maybeSingle();
  if (landError) throw landError;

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
    .eq("selected", true)
    .order("match_score", { ascending: false })
    .limit(20);
  if (controlsError) throw controlsError;

  const latest = latestByMetric(snapshots ?? []);
  return {
    aoi: {
      id: aoi.id,
      slug: aoi.slug,
      name: aoi.name,
      chapter_id: aoi.chapter_id,
      buffer_meters: aoi.buffer_meters,
      area_hectares: aoi.area_hectares,
    },
    latest_metrics: latest,
    biomass,
    land,
    covariates,
    matched_controls: controls ?? [],
  };
}

function rulesBasedReport(snapshot: JsonRecord) {
  const latest = (snapshot.latest_metrics ?? {}) as Record<string, JsonRecord>;
  const biomass = (snapshot.biomass ?? {}) as JsonRecord;
  const aoi = (snapshot.aoi ?? {}) as JsonRecord;
  const covariates = (snapshot.covariates ?? {}) as JsonRecord;
  const controls = (snapshot.matched_controls ?? []) as JsonRecord[];
  const kndvi = num(latest.greenness?.mean);
  const dprvi = num(latest.radar_dprvi?.mean);
  const treeProbability = num(latest.dynamic_tree_probability?.mean) ??
    num((covariates.dynamic_world as JsonRecord | undefined)?.tree_probability);
  const rootShoot = biomassRootShootConfig(aoi);
  const biomassEstimate = estimateBiomassCarbon({
    areaHa: num(biomass.area_hectares) ?? num(aoi.area_hectares) ?? 0,
    agbMgHa: num(biomass.agb_mg_per_ha) ?? 0,
    agbSeMgHa: num(biomass.agb_se_mg_per_ha),
    rootShoot,
    carbonFraction: num(biomass.carbon_fraction) ?? CARBON_FRACTION,
  });
  const hasRootRange = rootShoot.min !== rootShoot.max;
  const co2e = hasRootRange ? biomassEstimate.totalCo2eTMin : num(biomass.co2e_tonnes);
  const co2eRangeMax = hasRootRange ? biomassEstimate.totalCo2eTMax : null;
  const aboveGroundCo2e = biomassEstimate.aboveGroundCo2eT;
  const co2eLo = num(biomass.co2e_lo95);
  const co2eHi = num(biomass.co2e_hi95);
  const biomassConfidence = num(biomass.confidence);
  const metricConfidence = num(latest.ai_confidence?.mean) ??
    mean([num(latest.greenness?.quality), num(latest.radar_dprvi?.quality), num(latest.hls_kndvi?.quality)]);
  const controlConfidence = controls.length ? Math.min(1, controls.length / 20) : 0;
  const score = mean([biomassConfidence, metricConfidence, controlConfidence]);
  const level = confidenceLevel(score);
  const keyFindings = [
    kndvi == null ? null : `Latest kNDVI is ${kndvi.toFixed(3)}, used as the headline greenness and stocking-index proxy.`,
    dprvi == null ? null : `Latest Sentinel-1 DpRVI is ${dprvi.toFixed(3)}, adding cloud-safe radar structure evidence.`,
    treeProbability == null ? null : `Dynamic World tree probability is ${treeProbability.toFixed(2)}, useful for tree/crop/bare-ground attribution checks.`,
    co2e == null ? null : hasRootRange && co2eRangeMax != null
      ? `Standing biomass screening estimate is ${co2e.toFixed(0)}-${co2eRangeMax.toFixed(0)} tCO2e including roots; above-ground-only stock is ${aboveGroundCo2e.toFixed(0)} tCO2e.`
      : `Standing biomass estimate is ${co2e.toFixed(0)} tCO2e${co2eLo != null && co2eHi != null ? ` with a 95% interval of ${co2eLo.toFixed(0)}-${co2eHi.toFixed(0)} tCO2e` : ""}.`,
    controls.length ? `${controls.length} selected matched-control candidates are available for benchmark construction.` : "Matched-control candidates are not populated yet.",
  ].filter(Boolean);
  const caveats = [
    "This report explains remote-sensing evidence; it does not verify carbon removals or count individual young trees.",
    "Carbon values are inferred from biomass proxies and should remain separate from POP-reported planting counts.",
    "Additionality should be read as pending unless a project-vs-control stocking-index benchmark has been computed and validated.",
  ];
  const recommendedActions = [
    controls.length ? "Compute the monthly project-minus-control stocking-index trajectory." : "Run the context job to populate matched-control candidates.",
    "Add field or drone survival counts for young plantings before claiming removals.",
    "Use the uncertainty interval, not a single CO2e number, in donor and audit-facing views.",
  ];
  return {
    summary: [
      `The site has ${level} AI/MRV confidence based on available satellite coverage, biomass uncertainty, and matched-control readiness.`,
      kndvi == null ? "The kNDVI series is not populated yet." : "The current greenness signal is available and should be interpreted against seasonal baselines and controls.",
      co2e == null ? "The biomass table is not populated yet." : "The biomass number represents estimated standing stock, not verified net removals.",
    ].join(" "),
    confidence_level: level,
    confidence_score: score,
    key_findings: keyFindings,
    caveats,
    recommended_actions: recommendedActions,
    report_json: {
      generated_by: "rules-based-summary",
      kndvi,
      dprvi,
      tree_probability: treeProbability,
      co2e_tonnes: co2e,
      co2e_tonnes_max: co2eRangeMax,
      above_ground_co2e_tonnes: aboveGroundCo2e,
      root_shoot_ratio_min: rootShoot.min,
      root_shoot_ratio_max: rootShoot.max,
      selected_controls_n: controls.length,
    },
  };
}

async function geminiReport(snapshot: JsonRecord, rulesBased: ReturnType<typeof rulesBasedReport>) {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return null;
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  const prompt = [
    "You are generating a concise satellite MRV dashboard report.",
    "Use only the JSON source snapshot and the scientific guardrails below.",
    "Do not claim verified carbon removals, individual tree counts, or additionality unless the source snapshot explicitly supports it.",
    "Return JSON matching the response schema.",
    "",
    "Guardrails:",
    "- LLM output is a reporting layer, not the carbon-estimation engine.",
    "- Carbon values are biomass-derived standing-stock estimates with uncertainty.",
    "- Additionality requires project-vs-matched-control comparison.",
    "- Young trees require field or drone verification.",
    "",
    `Rules-based report for tone and minimum content: ${JSON.stringify(rulesBased)}`,
    `Source snapshot: ${JSON.stringify(snapshot)}`,
  ].join("\n");

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              summary: { type: "STRING" },
              confidence_level: { type: "STRING", enum: ["low", "medium", "high"] },
              confidence_score: { type: "NUMBER" },
              key_findings: { type: "ARRAY", items: { type: "STRING" } },
              caveats: { type: "ARRAY", items: { type: "STRING" } },
              recommended_actions: { type: "ARRAY", items: { type: "STRING" } },
              report_json: { type: "OBJECT" },
            },
            required: ["summary", "confidence_level", "confidence_score", "key_findings", "caveats", "recommended_actions", "report_json"],
          },
        },
      }),
    },
  );
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body?.error?.message || `Gemini request failed with ${response.status}`);
  }
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text || typeof text !== "string") throw new Error("Gemini response did not include JSON text");
  const parsed = JSON.parse(text);
  return { model, parsed };
}

async function handler(req: Request) {
  try {
    const url = new URL(req.url);
    const refresh = url.searchParams.get("refresh") === "1" || req.method === "POST";
    const aoi = await aoiFromRequest(req);

    if (!refresh) {
      const { data: cached, error: cachedError } = await supabaseAdmin
        .from("ai_site_reports")
        .select("*")
        .eq("aoi_id", aoi.id)
        .maybeSingle();
      if (cachedError) throw cachedError;
      if (cached) {
        return ok({ report: cached }, 200, SHORT_CACHE);
      }
    }

    const snapshot = await sourceSnapshot(aoi);
    const rulesBased = rulesBasedReport(snapshot);
    let provider = "rules_based";
    let modelName = "rules-based-summary";
    let status: "generated" | "rules_based" = "rules_based";
    let report = rulesBased;
    let runStatus: "succeeded" | "failed" | "skipped" = "succeeded";
    let runError: string | null = null;

    try {
      const generated = await geminiReport(snapshot, rulesBased);
      if (generated) {
        provider = "gemini";
        modelName = generated.model;
        status = "generated";
        report = {
          ...rulesBased,
          ...generated.parsed,
          confidence_score: num(generated.parsed.confidence_score) ?? rulesBased.confidence_score,
          confidence_level: ["low", "medium", "high"].includes(generated.parsed.confidence_level)
            ? generated.parsed.confidence_level
            : rulesBased.confidence_level,
          key_findings: Array.isArray(generated.parsed.key_findings) ? generated.parsed.key_findings : rulesBased.key_findings,
          caveats: Array.isArray(generated.parsed.caveats) ? generated.parsed.caveats : rulesBased.caveats,
          recommended_actions: Array.isArray(generated.parsed.recommended_actions)
            ? generated.parsed.recommended_actions
            : rulesBased.recommended_actions,
          report_json: typeof generated.parsed.report_json === "object" && generated.parsed.report_json
            ? generated.parsed.report_json
            : rulesBased.report_json,
        };
      } else {
        runStatus = "skipped";
      }
    } catch (error) {
      provider = "rules_based";
      modelName = "rules-based-summary";
      status = "rules_based";
      runStatus = "failed";
      runError = error instanceof Error ? error.message : "Gemini report generation failed";
    }

    await supabaseAdmin
      .from("ai_model_runs")
      .insert({
        aoi_id: aoi.id,
        provider: provider === "gemini" ? "gemini" : "local",
        model_name: modelName,
        task: "site_mrv_report",
        status: runStatus,
        input_summary: {
          aoi_slug: aoi.slug,
          metric_keys: Object.keys((snapshot.latest_metrics ?? {}) as JsonRecord),
          has_gemini_key: Boolean(Deno.env.get("GEMINI_API_KEY")),
        },
        output: runStatus === "failed" ? {} : report.report_json,
        error: runError,
        completed_at: new Date().toISOString(),
      });

    const row = {
      aoi_id: aoi.id,
      generated_at: new Date().toISOString(),
      provider,
      model_name: modelName,
      status,
      summary: String(report.summary),
      confidence_level: report.confidence_level,
      confidence_score: report.confidence_score,
      key_findings: report.key_findings,
      caveats: report.caveats,
      recommended_actions: report.recommended_actions,
      report_json: report.report_json,
      source_snapshot: snapshot,
    };
    const { data: saved, error: saveError } = await supabaseAdmin
      .from("ai_site_reports")
      .upsert(row, { onConflict: "aoi_id" })
      .select("*")
      .single();
    if (saveError) throw saveError;
    return ok({ report: saved }, 200, NO_STORE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "ai-report failed", 500);
  }
}

Deno.serve(withCors(handler));

import { monthRange, shiftMonths, thisMonthStart } from "./dates.ts";
import { supabaseAdmin } from "./db.ts";
import { ok, fail } from "./response.ts";
import type { ProcessingTarget } from "./gee-metrics.ts";

type MetricPoint = {
  date: string;
  value: number | null;
  quality: number | null;
};

type BacktestResult = {
  modelName: "seasonal_naive" | "trend_adjusted";
  horizonMonths: number;
  folds: number;
  mae: number | null;
  rmse: number | null;
  intervalCoverage: number | null;
  residualStd: number | null;
  residuals: number[];
};

const TARGET_METRIC = "greenness";
const MODEL_VERSION = "supabase-seasonal-trend-v1";
const HORIZONS = [1, 3];
const CACHE = {
  "Cache-Control": "public, max-age=60, s-maxage=900, stale-while-revalidate=3600",
};
const NO_STORE = { "Cache-Control": "no-store" };

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function stddev(values: number[]) {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg == null) return null;
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function rmse(errors: number[]) {
  return errors.length ? Math.sqrt(errors.reduce((sum, value) => sum + value ** 2, 0) / errors.length) : null;
}

function absMean(errors: number[]) {
  return errors.length ? errors.reduce((sum, value) => sum + Math.abs(value), 0) / errors.length : null;
}

function monthOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCMonth();
}

function recentObserved(points: MetricPoint[], count: number) {
  return points.filter((point) => point.value != null).slice(-count) as Array<MetricPoint & { value: number }>;
}

function seasonalForecast(training: MetricPoint[], targetMonth: string): number | null {
  const targetMonthIndex = monthOf(targetMonth);
  const sameMonth = training
    .filter((point): point is MetricPoint & { value: number } =>
      point.value != null && monthOf(point.date) === targetMonthIndex
    )
    .slice(-3)
    .map((point) => point.value);
  if (sameMonth.length) return mean(sameMonth);
  return mean(recentObserved(training, 6).map((point) => point.value));
}

function trendSlope(training: MetricPoint[]) {
  const points = recentObserved(training, 6);
  if (points.length < 3) return 0;
  const xs = points.map((_, index) => index);
  const ys = points.map((point) => point.value);
  const xAvg = mean(xs) ?? 0;
  const yAvg = mean(ys) ?? 0;
  const denom = xs.reduce((sum, x) => sum + (x - xAvg) ** 2, 0);
  if (!denom) return 0;
  return xs.reduce((sum, x, index) => sum + (x - xAvg) * (ys[index] - yAvg), 0) / denom;
}

function trendForecast(training: MetricPoint[], horizonMonths: number, targetMonth: string) {
  const seasonal = seasonalForecast(training, targetMonth);
  const latest = recentObserved(training, 1)[0]?.value ?? null;
  const slope = trendSlope(training);
  if (seasonal == null && latest == null) return null;
  const base = seasonal ?? latest ?? 0;
  return Math.max(0, Math.min(1, base + slope * horizonMonths));
}

function forecastFor(
  modelName: "seasonal_naive" | "trend_adjusted",
  training: MetricPoint[],
  horizonMonths: number,
  targetMonth: string,
) {
  return modelName === "trend_adjusted"
    ? trendForecast(training, horizonMonths, targetMonth)
    : seasonalForecast(training, targetMonth);
}

function intervalCoverage(residuals: number[], forecasts: number[], actuals: number[]) {
  const residualSe = stddev(residuals);
  if (residualSe == null || !forecasts.length) return null;
  const covered = forecasts.filter((forecast, index) => {
    const lo = forecast - 1.96 * residualSe;
    const hi = forecast + 1.96 * residualSe;
    return actuals[index] >= lo && actuals[index] <= hi;
  });
  return covered.length / forecasts.length;
}

function backtest(
  points: MetricPoint[],
  horizonMonths: number,
  modelName: "seasonal_naive" | "trend_adjusted",
): BacktestResult {
  const errors: number[] = [];
  const forecasts: number[] = [];
  const actuals: number[] = [];
  for (let trainEnd = 12; trainEnd <= points.length - horizonMonths; trainEnd += 1) {
    const training = points.slice(0, trainEnd);
    const actualPoint = points[trainEnd + horizonMonths - 1];
    if (!actualPoint || actualPoint.value == null) continue;
    const forecast = forecastFor(modelName, training, horizonMonths, actualPoint.date);
    if (forecast == null) continue;
    forecasts.push(forecast);
    actuals.push(actualPoint.value);
    errors.push(actualPoint.value - forecast);
  }
  return {
    modelName,
    horizonMonths,
    folds: errors.length,
    mae: absMean(errors),
    rmse: rmse(errors),
    intervalCoverage: intervalCoverage(errors, forecasts, actuals),
    residualStd: stddev(errors),
    residuals: errors,
  };
}

function riskFor(anomaly: number | null, promoted: boolean) {
  if (!promoted || anomaly == null) {
    return {
      riskLabel: "unavailable" as const,
      riskReason: "Forecast is not promoted for risk use until the trend-adjusted model beats seasonal naive in rolling backtests.",
    };
  }
  if (anomaly <= -0.08) {
    return {
      riskLabel: "high" as const,
      riskReason: "Forecast greenness is at least 0.08 below the seasonal expectation.",
    };
  }
  if (anomaly <= -0.04) {
    return {
      riskLabel: "moderate" as const,
      riskReason: "Forecast greenness is 0.04-0.08 below the seasonal expectation.",
    };
  }
  return {
    riskLabel: "low" as const,
    riskReason: "Forecast greenness is near or above the seasonal expectation.",
  };
}

async function loadGreenness(aoiId: string): Promise<MetricPoint[]> {
  const { data, error } = await supabaseAdmin
    .from("metric_snapshots")
    .select("period_month, mean, quality")
    .eq("aoi_id", aoiId)
    .eq("metric_key", TARGET_METRIC)
    .order("period_month");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    date: row.period_month,
    value: num(row.mean),
    quality: num(row.quality),
  }));
}

async function upsertRun(target: ProcessingTarget, row: Record<string, unknown>) {
  const { data, error } = await supabaseAdmin
    .from("prediction_runs")
    .upsert(row, {
      onConflict: "aoi_id,target_metric_key,generated_month,model_version",
    })
    .select("*")
    .single();
  if (error) throw error;
  await Promise.all([
    supabaseAdmin.from("prediction_series").delete().eq("run_id", data.id),
    supabaseAdmin.from("prediction_backtests").delete().eq("run_id", data.id),
    supabaseAdmin.from("prediction_monitoring").delete().eq("run_id", data.id),
  ]);
  return data;
}

function monitoringValues(points: MetricPoint[], inputEnd: string, latestInputMonth: string | null, unavailableReasons: string[]) {
  const observed = points.filter((point) => point.value != null);
  const expectedMonths = monthRange("2020-01-01", inputEnd).length;
  const missingMonths = Math.max(0, expectedMonths - observed.length);
  const qualityValues = recentObserved(points, 12)
    .map((point) => point.quality)
    .filter((value): value is number => value != null);
  const baselineValues = points
    .filter((point): point is MetricPoint & { value: number } =>
      point.value != null && point.date >= "2020-01-01" && point.date < "2022-01-01"
    )
    .map((point) => point.value);
  const recentValues = recentObserved(points, 6).map((point) => point.value);
  const baseline = mean(baselineValues);
  const recent = mean(recentValues);
  const freshnessDays = latestInputMonth
    ? Math.max(0, Math.round((Date.now() - new Date(`${latestInputMonth}T00:00:00Z`).getTime()) / 86_400_000))
    : null;
  return {
    latestInputMonth,
    freshnessDays,
    inputPoints: observed.length,
    missingMonths,
    driftScore: baseline != null && recent != null ? Math.min(1, Math.abs(recent - baseline) / 0.25) : null,
    qualityScore: mean(qualityValues),
    unavailableReasons,
  };
}

async function saveUnavailable(target: ProcessingTarget, points: MetricPoint[], reasons: string[]) {
  const latest = recentObserved(points, 1)[0] ?? null;
  const generatedMonth = latest?.date ?? thisMonthStart();
  const inputEnd = latest?.date ? shiftMonths(latest.date, 1) : generatedMonth;
  const run = await upsertRun(target, {
    aoi_id: target.aoi_id,
    target_metric_key: TARGET_METRIC,
    model_version: MODEL_VERSION,
    selected_model: "unavailable",
    status: "unavailable",
    generated_month: generatedMonth,
    input_start: points[0]?.date ?? null,
    input_end: inputEnd,
    horizon_months: HORIZONS,
    input_points: points.filter((point) => point.value != null).length,
    latest_input_month: latest?.date ?? null,
    unavailable_reasons: reasons,
    metadata: { method: "seasonal naive versus trend-adjusted rolling backtest" },
    generated_at: new Date().toISOString(),
  });
  const monitoring = monitoringValues(points, inputEnd, latest?.date ?? null, reasons);
  const { error } = await supabaseAdmin.from("prediction_monitoring").insert({
    run_id: run.id,
    aoi_id: target.aoi_id,
    target_metric_key: TARGET_METRIC,
    latest_input_month: monitoring.latestInputMonth,
    freshness_days: monitoring.freshnessDays,
    input_points: monitoring.inputPoints,
    missing_months: monitoring.missingMonths,
    drift_score: monitoring.driftScore,
    quality_score: monitoring.qualityScore,
    unavailable_reasons: reasons,
  });
  if (error) throw error;
  return { status: "unavailable", runId: run.id, reasons };
}

export async function computePredictions(target: ProcessingTarget) {
  const points = await loadGreenness(target.aoi_id);
  const observed = points.filter((point) => point.value != null);
  const latest = recentObserved(points, 1)[0] ?? null;
  if (observed.length < 24 || !latest) {
    return saveUnavailable(target, points, [
      "At least 24 non-null monthly greenness observations are required before rolling backtests can promote a forecast.",
    ]);
  }

  const backtests = HORIZONS.flatMap((horizon) => [
    backtest(points, horizon, "seasonal_naive"),
    backtest(points, horizon, "trend_adjusted"),
  ]);
  const enoughFolds = backtests.every((result) => result.folds >= 6 && result.mae != null);
  if (!enoughFolds) {
    return saveUnavailable(target, points, [
      "Rolling-origin backtests did not have at least six valid folds for every configured horizon.",
    ]);
  }

  const seasonalMae = mean(backtests.filter((result) => result.modelName === "seasonal_naive").map((result) => result.mae as number));
  const trendMae = mean(backtests.filter((result) => result.modelName === "trend_adjusted").map((result) => result.mae as number));
  const promoted = trendMae != null && seasonalMae != null && trendMae < seasonalMae;
  const selectedModel = promoted ? "trend_adjusted" : "seasonal_naive";
  const status = promoted ? "succeeded" : "unpromoted";
  const generatedMonth = latest.date;
  const inputEnd = shiftMonths(latest.date, 1);
  const reasons = promoted ? [] : [
    "Trend-adjusted forecast did not beat seasonal naive in rolling-origin backtests; forecasts are shown for transparency but risk is not promoted.",
  ];

  const run = await upsertRun(target, {
    aoi_id: target.aoi_id,
    target_metric_key: TARGET_METRIC,
    model_version: MODEL_VERSION,
    selected_model: selectedModel,
    status,
    generated_month: generatedMonth,
    input_start: points[0]?.date ?? null,
    input_end: inputEnd,
    horizon_months: HORIZONS,
    input_points: observed.length,
    latest_input_month: latest.date,
    unavailable_reasons: reasons,
    metadata: {
      seasonal_mae: seasonalMae,
      trend_mae: trendMae,
      promotion_rule: "trend_adjusted_mae < seasonal_naive_mae",
    },
    generated_at: new Date().toISOString(),
  });

  const backtestRows = backtests.map((result) => {
    const baseline = backtests.find((candidate) =>
      candidate.modelName === "seasonal_naive" && candidate.horizonMonths === result.horizonMonths
    );
    return {
      run_id: run.id,
      aoi_id: target.aoi_id,
      target_metric_key: TARGET_METRIC,
      model_name: result.modelName,
      horizon_months: result.horizonMonths,
      folds: result.folds,
      mae: result.mae,
      rmse: result.rmse,
      interval_coverage: result.intervalCoverage,
      baseline_mae: baseline?.mae ?? null,
      promoted: promoted && result.modelName === "trend_adjusted",
      metrics: {
        residual_std: result.residualStd,
        residuals_n: result.residuals.length,
      },
    };
  });
  const { error: backtestError } = await supabaseAdmin.from("prediction_backtests").insert(backtestRows);
  if (backtestError) throw backtestError;

  const selectedBacktests = backtests.filter((result) => result.modelName === selectedModel);
  const forecastRows = HORIZONS.map((horizon) => {
    const forecastMonth = shiftMonths(latest.date, horizon);
    const expected = seasonalForecast(points, forecastMonth);
    const forecast = forecastFor(selectedModel, points, horizon, forecastMonth);
    const selectedBacktest = selectedBacktests.find((result) => result.horizonMonths === horizon);
    const residualStd = selectedBacktest?.residualStd ?? 0;
    const lower95 = forecast == null ? null : Math.max(0, forecast - 1.96 * residualStd);
    const upper95 = forecast == null ? null : Math.min(1, forecast + 1.96 * residualStd);
    const anomaly = forecast != null && expected != null ? forecast - expected : null;
    const risk = riskFor(anomaly, promoted);
    return {
      run_id: run.id,
      aoi_id: target.aoi_id,
      target_metric_key: TARGET_METRIC,
      forecast_month: forecastMonth,
      horizon_months: horizon,
      model_name: selectedModel,
      observed_value: null,
      expected_value: expected,
      forecast_value: forecast,
      lower95,
      upper95,
      anomaly_value: anomaly,
      promoted,
      risk_label: risk.riskLabel,
      risk_reason: risk.riskReason,
    };
  });
  const { error: forecastError } = await supabaseAdmin.from("prediction_series").insert(forecastRows);
  if (forecastError) throw forecastError;

  const monitoring = monitoringValues(points, inputEnd, latest.date, reasons);
  const { error: monitoringError } = await supabaseAdmin.from("prediction_monitoring").insert({
    run_id: run.id,
    aoi_id: target.aoi_id,
    target_metric_key: TARGET_METRIC,
    latest_input_month: monitoring.latestInputMonth,
    freshness_days: monitoring.freshnessDays,
    input_points: monitoring.inputPoints,
    missing_months: monitoring.missingMonths,
    drift_score: monitoring.driftScore,
    quality_score: monitoring.qualityScore,
    unavailable_reasons: reasons,
  });
  if (monitoringError) throw monitoringError;

  return {
    status,
    runId: run.id,
    selectedModel,
    promoted,
    seasonalMae,
    trendMae,
    forecasts: forecastRows.length,
  };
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
    throw new Error("siteId, slug, or aoi_id is required for prediction reads");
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

export async function predictionResponse(req: Request) {
  try {
    const aoi = await aoiFromRequest(req);
    const { data: run, error: runError } = await supabaseAdmin
      .from("prediction_runs")
      .select("*")
      .eq("aoi_id", aoi.id)
      .eq("target_metric_key", TARGET_METRIC)
      .order("generated_month", { ascending: false })
      .order("generated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (runError) throw runError;

    const { data: measured, error: measuredError } = await supabaseAdmin
      .from("metric_snapshots")
      .select("period_month, mean, quality")
      .eq("aoi_id", aoi.id)
      .eq("metric_key", TARGET_METRIC)
      .order("period_month");
    if (measuredError) throw measuredError;

    if (!run) {
      return ok({
        label: aoi.name,
        targetMetric: TARGET_METRIC,
        status: "unavailable",
        selectedModel: "unavailable",
        modelVersion: MODEL_VERSION,
        generatedMonth: null,
        latestInputMonth: null,
        unavailableReasons: ["Prediction batch has not run for this AOI yet."],
        measured: (measured ?? []).map((row) => ({ date: row.period_month, value: num(row.mean), quality: num(row.quality) })),
        forecasts: [],
        backtests: [],
        monitoring: null,
        guardrails: [
          "Forecasts are screening signals only.",
          "The prediction layer does not claim tree survival, verified removals, or POP-attributable additionality.",
        ],
      }, 200, NO_STORE);
    }

    const [{ data: series, error: seriesError }, { data: backtests, error: backtestError }, { data: monitoring, error: monitoringError }] =
      await Promise.all([
        supabaseAdmin
          .from("prediction_series")
          .select("*")
          .eq("run_id", run.id)
          .order("forecast_month"),
        supabaseAdmin
          .from("prediction_backtests")
          .select("*")
          .eq("run_id", run.id)
          .order("horizon_months")
          .order("model_name"),
        supabaseAdmin
          .from("prediction_monitoring")
          .select("*")
          .eq("run_id", run.id)
          .maybeSingle(),
      ]);
    if (seriesError) throw seriesError;
    if (backtestError) throw backtestError;
    if (monitoringError) throw monitoringError;

    return ok({
      label: aoi.name,
      targetMetric: TARGET_METRIC,
      status: run.status,
      selectedModel: run.selected_model,
      modelVersion: run.model_version,
      generatedMonth: run.generated_month,
      generatedAt: run.generated_at,
      inputStart: run.input_start,
      inputEnd: run.input_end,
      latestInputMonth: run.latest_input_month,
      horizons: run.horizon_months ?? HORIZONS,
      unavailableReasons: run.unavailable_reasons ?? [],
      measured: (measured ?? []).map((row) => ({ date: row.period_month, value: num(row.mean), quality: num(row.quality) })),
      forecasts: (series ?? []).map((row) => ({
        date: row.forecast_month,
        horizonMonths: row.horizon_months,
        modelName: row.model_name,
        forecastValue: num(row.forecast_value),
        expectedValue: num(row.expected_value),
        lower95: num(row.lower95),
        upper95: num(row.upper95),
        anomalyValue: num(row.anomaly_value),
        promoted: Boolean(row.promoted),
        riskLabel: row.risk_label,
        riskReason: row.risk_reason,
      })),
      backtests: (backtests ?? []).map((row) => ({
        modelName: row.model_name,
        horizonMonths: row.horizon_months,
        folds: row.folds,
        mae: num(row.mae),
        rmse: num(row.rmse),
        intervalCoverage: num(row.interval_coverage),
        baselineMae: num(row.baseline_mae),
        promoted: Boolean(row.promoted),
        metrics: row.metrics ?? {},
      })),
      monitoring: monitoring
        ? {
          latestInputMonth: monitoring.latest_input_month,
          freshnessDays: monitoring.freshness_days,
          inputPoints: monitoring.input_points,
          missingMonths: monitoring.missing_months,
          driftScore: num(monitoring.drift_score),
          qualityScore: num(monitoring.quality_score),
          unavailableReasons: monitoring.unavailable_reasons ?? [],
          checkedAt: monitoring.checked_at,
        }
        : null,
      guardrails: [
        "Forecasts are screening signals only.",
        "The prediction layer does not claim tree survival, verified removals, or POP-attributable additionality.",
      ],
    }, 200, run.status === "unavailable" ? NO_STORE : CACHE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "predictions failed", 500);
  }
}

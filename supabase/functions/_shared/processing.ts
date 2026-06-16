import { shiftMonths, thisMonthStart } from "./dates.ts";
import { supabaseAdmin } from "./db.ts";
import {
  computeContext,
  computeMetricSnapshots,
  ProcessingTarget,
  renderMapFrames,
  upsertSnapshots,
} from "./gee-metrics.ts";
import { computePredictions } from "./predictions.ts";

export function targetFromRow(row: any): ProcessingTarget {
  return {
    aoi_id: row.aoi_id ?? row.id,
    aoi_slug: row.aoi_slug ?? row.slug,
    aoi_name: row.aoi_name ?? row.name,
    chapter_id: row.chapter_id ?? null,
    geometry: row.geometry,
    bounds: row.bounds,
    buffer_meters: row.buffer_meters,
  };
}

export async function getTargetBySlug(slug: string): Promise<ProcessingTarget> {
  const { data, error } = await supabaseAdmin
    .from("aoi_api")
    .select("id, slug, name, chapter_id, geometry, buffer_meters")
    .eq("slug", slug)
    .single();
  if (error) throw error;
  return targetFromRow(data);
}

export async function getTargetById(aoiId: string): Promise<ProcessingTarget> {
  const { data, error } = await supabaseAdmin
    .from("aoi_api")
    .select("id, slug, name, chapter_id, geometry, buffer_meters")
    .eq("id", aoiId)
    .single();
  if (error) throw error;
  return targetFromRow(data);
}

export async function processTarget(
  target: ProcessingTarget,
  jobType: "metrics" | "map_frames" | "context" | "full" | "predictions",
  start?: string | null,
  end?: string | null,
  metricKey?: string | null,
) {
  const periodFrom = start ?? "2020-01-01";
  const periodTo = end ?? thisMonthStart();
  const result: Record<string, unknown> = {};

  if (jobType === "metrics" || jobType === "full") {
    const rows = await computeMetricSnapshots(target, periodFrom, periodTo, metricKey);
    result.metric_snapshots = await upsertSnapshots(rows);
  }

  if (jobType === "map_frames" || jobType === "full") {
    const frames = await renderMapFrames(target, periodFrom, periodTo, metricKey);
    result.map_frames = { count: frames.length };
  }

  if (jobType === "context" || jobType === "full") {
    result.context = await computeContext(target);
  }

  if (jobType === "predictions" || jobType === "full") {
    result.predictions = await computePredictions(target);
  }

  await supabaseAdmin.rpc("refresh_aoi_summary").throwOnError();
  return result;
}

export async function claimNextJob() {
  const { data, error } = await supabaseAdmin.rpc("claim_next_processing_job");
  if (error) throw error;
  return (data?.[0] ?? null) as any | null;
}

export async function markJobDone(jobId: string, extra: Record<string, unknown> = {}) {
  const { error } = await supabaseAdmin
    .from("processing_jobs")
    .update({ status: "done", finished_at: new Date().toISOString(), error: null, params: extra })
    .eq("id", jobId);
  if (error) throw error;
}

export async function markJobError(jobId: string, message: string) {
  const { error } = await supabaseAdmin
    .from("processing_jobs")
    .update({ status: "error", finished_at: new Date().toISOString(), error: message })
    .eq("id", jobId);
  if (error) throw error;
}

export function chunkMonths(from: string, to: string, chunkSize = 12) {
  const chunks: { period_from: string; period_to: string }[] = [];
  let cursor = from;
  while (cursor < to) {
    const next = shiftMonths(cursor, chunkSize);
    chunks.push({ period_from: cursor, period_to: next < to ? next : to });
    cursor = next;
  }
  return chunks;
}

export async function enqueueBackfill(aoiId: string, from = "2020-01-01", to = thisMonthStart()) {
  const metricChunks = chunkMonths(from, to, 3);
  const mapChunks = chunkMonths(from, to, 3);
  const currentMapMetrics = ["greenness"];
  const jobs = [
    { aoi_id: aoiId, job_type: "context" },
    ...metricChunks.map((chunk) => ({ aoi_id: aoiId, job_type: "metrics", ...chunk })),
    ...mapChunks.flatMap((chunk) =>
      currentMapMetrics.map((metric_key) => ({ aoi_id: aoiId, job_type: "map_frames", metric_key, ...chunk }))
    ),
    { aoi_id: aoiId, job_type: "predictions" },
  ];
  const { data, error } = await supabaseAdmin.from("processing_jobs").insert(jobs).select("id");
  if (error) throw error;
  return data ?? [];
}

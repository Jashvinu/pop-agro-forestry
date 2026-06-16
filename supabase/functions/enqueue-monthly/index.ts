import { requireServiceRole } from "../_shared/auth.ts";
import { withCors } from "../_shared/cors.ts";
import { lastCompleteMonthStart, nextMonthStart } from "../_shared/dates.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import { fail, ok } from "../_shared/response.ts";

Deno.serve(withCors(async (req) => {
  try {
    requireServiceRole(req);
    const body = await req.json().catch(() => ({}));
    const dryRun = body.dryRun === true || new URL(req.url).searchParams.get("dryRun") === "true";
    const month = lastCompleteMonthStart();
    const end = nextMonthStart(month);
    const { data: aois, error: aoiError } = await supabaseAdmin.from("aois").select("id").eq("is_public", true);
    if (aoiError) throw aoiError;

    const jobs = [];
    for (const aoi of aois ?? []) {
      const { count, error } = await supabaseAdmin
        .from("metric_snapshots")
        .select("id", { count: "exact", head: true })
        .eq("aoi_id", aoi.id)
        .eq("metric_key", "greenness")
        .eq("period_month", month);
      if (error) throw error;
      if (!count) {
        jobs.push(
          { aoi_id: aoi.id, job_type: "metrics", period_from: month, period_to: end },
          { aoi_id: aoi.id, job_type: "map_frames", metric_key: "greenness", period_from: month, period_to: end },
        );
      }
      const { count: predictionCount, error: predictionError } = await supabaseAdmin
        .from("prediction_runs")
        .select("id", { count: "exact", head: true })
        .eq("aoi_id", aoi.id)
        .eq("target_metric_key", "greenness")
        .eq("generated_month", month);
      if (predictionError) throw predictionError;
      if (!predictionCount) {
        jobs.push({ aoi_id: aoi.id, job_type: "predictions" });
      }
    }

    if (dryRun) {
      return ok({ month, dryRun: true, wouldQueue: jobs.length });
    }

    const { data, error } = jobs.length
      ? await supabaseAdmin.from("processing_jobs").insert(jobs).select("id")
      : { data: [], error: null };
    if (error) throw error;
    return ok({ month, queued: data?.length ?? 0 });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "enqueue-monthly failed", 500);
  }
}));

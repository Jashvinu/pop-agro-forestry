import { requireServiceRole } from "../_shared/auth.ts";
import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { claimNextJob, markJobDone, markJobError, processTarget, targetFromRow } from "../_shared/processing.ts";

function boundedNumber(values: unknown[], fallback: number, min: number, max: number) {
  for (const value of values) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.max(min, Math.min(max, Math.floor(parsed)));
  }
  return fallback;
}

function boundedMaxJobs(...values: unknown[]) {
  return boundedNumber(values, 2, 1, 2);
}

function boundedMaxSeconds(...values: unknown[]) {
  return boundedNumber(values, 40, 10, 50);
}

Deno.serve(withCors(async (req) => {
  let currentJob: any | null = null;
  const startedAt = Date.now();
  try {
    requireServiceRole(req);
    const body = await req.json().catch(() => ({}));
    const url = new URL(req.url);
    const maxJobs = boundedMaxJobs(body.maxJobs, url.searchParams.get("maxJobs"));
    const maxSeconds = boundedMaxSeconds(body.maxSeconds, url.searchParams.get("maxSeconds"));
    const deadlineMs = startedAt + maxSeconds * 1000;
    const jobReserveMs = 16_000;
    const jobs = [];
    const errors = [];
    let stoppedReason: string | null = null;

    for (let i = 0; i < maxJobs; i += 1) {
      if ((jobs.length || errors.length) && Date.now() + jobReserveMs >= deadlineMs) {
        stoppedReason = "time_budget";
        break;
      }
      currentJob = await claimNextJob();
      if (!currentJob) break;
      try {
        const result = await processTarget(
          targetFromRow(currentJob),
          currentJob.job_type,
          currentJob.period_from,
          currentJob.period_to,
          currentJob.metric_key,
        );
        await markJobDone(currentJob.id, { result });
        jobs.push({ id: currentJob.id, jobType: currentJob.job_type, metricKey: currentJob.metric_key, result });
      } catch (error) {
        const message = error instanceof Error ? error.message : "job failed";
        await markJobError(currentJob.id, message).catch((e) => console.error("[run-jobs] mark error failed", e));
        errors.push({ id: currentJob.id, jobType: currentJob.job_type, metricKey: currentJob.metric_key, message });
      } finally {
        currentJob = null;
      }
    }

    const elapsedMs = Date.now() - startedAt;
    if (!jobs.length && !errors.length) return ok({ idle: true, maxJobs, maxSeconds, elapsedMs });
    return ok({
      idle: false,
      processed: jobs.length,
      failed: errors.length,
      maxJobs,
      maxSeconds,
      elapsedMs,
      stoppedReason,
      jobs,
      errors,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "run-jobs failed";
    if (currentJob?.id) await markJobError(currentJob.id, message).catch((e) => console.error("[run-jobs] mark error failed", e));
    return fail(message, 500);
  }
}));

import { requireServiceRole } from "../_shared/auth.ts";
import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { getTargetById, getTargetBySlug, processTarget } from "../_shared/processing.ts";

Deno.serve(withCors(async (req) => {
  try {
    requireServiceRole(req);
    const body = await req.json().catch(() => ({}));
    const target = body.aoi_id ? await getTargetById(body.aoi_id) : await getTargetBySlug(body.siteId || body.slug);
    const result = await processTarget(target, "map_frames", body.period_from || body.start, body.period_to || body.end, body.metric_key);
    return ok({ result });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "render-map-frames failed", 500);
  }
}));


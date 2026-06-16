import { requireServiceRole } from "../_shared/auth.ts";
import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { getTargetById, getTargetBySlug, processTarget } from "../_shared/processing.ts";

Deno.serve(withCors(async (req) => {
  try {
    requireServiceRole(req);
    const body = await req.json().catch(() => ({}));
    const target = body.aoi_id ? await getTargetById(body.aoi_id) : await getTargetBySlug(body.siteId || body.slug);
    const result = await processTarget(target, "context");
    return ok({ result });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "compute-context failed", 500);
  }
}));


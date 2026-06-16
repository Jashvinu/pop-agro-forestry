import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { ee, evaluate, initializeEarthEngine, isInitialized } from "../_shared/earth-engine.ts";
import { supabaseAdmin } from "../_shared/db.ts";

Deno.serve(withCors(async () => {
  try {
    const { count, error } = await supabaseAdmin
      .from("metric_catalog")
      .select("metric_key", { count: "exact", head: true });
    if (error) throw error;
    await initializeEarthEngine();
    const ping = await evaluate<number>(ee.Number(1).add(1));
    return ok({
      ok: true,
      db: { ok: true, metricCount: count ?? 0 },
      earthEngine: { initialized: isInitialized(), ping },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "health failed", 500);
  }
}));


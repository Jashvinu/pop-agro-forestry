import { requireServiceRole } from "../_shared/auth.ts";
import { withCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import { fail, ok } from "../_shared/response.ts";

Deno.serve(withCors(async (req) => {
  try {
    requireServiceRole(req);
    const { error } = await supabaseAdmin.rpc("refresh_aoi_summary");
    if (error) throw error;
    return ok({ refreshed: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "refresh-summary failed", 500);
  }
}));


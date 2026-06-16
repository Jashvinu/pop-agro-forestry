import { withCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import { enqueueBackfill } from "../_shared/processing.ts";
import { fail, ok } from "../_shared/response.ts";

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== "POST") return fail("POST required", 405);
    const body = await req.json();
    if (!body?.geometry || body.geometry.type !== "Polygon") {
      return fail("GeoJSON Polygon geometry is required", 400);
    }
    const name = body.name || "Custom area";
    const slug = `${slugify(body.slug || name || "custom-area")}-${crypto.randomUUID().slice(0, 8)}`;
    const { data, error } = await supabaseAdmin.rpc("create_custom_aoi", {
      p_slug: slug,
      p_name: name,
      p_geometry: body.geometry,
      p_buffer_meters: body.buffer_meters ?? null,
      p_planting_date: body.planting_date ?? null,
      p_narrative: body.narrative ?? null,
    });
    if (error) throw error;
    const jobs = await enqueueBackfill(data.id);
    return ok({ aoi: { id: data.id, slug: data.slug, name: data.name }, queuedJobs: jobs.length }, 201);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "register-aoi failed", 500);
  }
}));


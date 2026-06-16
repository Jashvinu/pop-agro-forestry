import { withCors } from "../_shared/cors.ts";
import { fail, ok } from "../_shared/response.ts";
import { supabaseAdmin } from "../_shared/db.ts";

async function handler(req: Request) {
  try {
    if (req.method !== "POST") return fail("POST required", 405);
    const body = await req.json().catch(() => ({}));
    const aoiId = body.aoi_id || body.aoiId || null;
    const chipUrl = typeof body.chipUrl === "string" ? body.chipUrl : null;
    const features = body.features && typeof body.features === "object" ? body.features : null;
    const token = Deno.env.get("HF_TOKEN");
    const model = Deno.env.get("HF_BIOMASS_MODEL") || "ibm-granite/granite-geospatial-biomass";

    if (!token || (!chipUrl && !features)) {
      await supabaseAdmin.from("ai_model_runs").insert({
        aoi_id: aoiId,
        provider: "hugging_face",
        model_name: model,
        task: "biomass_inference",
        status: "skipped",
        input_summary: {
          has_hf_token: Boolean(token),
          has_chip_url: Boolean(chipUrl),
          has_features: Boolean(features),
          note: "Hugging Face biomass inference requires a prepared HLS chip or model-ready tensor payload.",
        },
        output: {},
        completed_at: new Date().toISOString(),
      });
      return ok({
        status: "skipped",
        model,
        message: "HF biomass model is configured as an integration point; provide HF_TOKEN plus a model-ready HLS chip/tensor payload to run inference.",
      });
    }

    const payload = chipUrl ? { inputs: chipUrl } : { inputs: features };
    const response = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const output = await response.json().catch(() => ({}));
    if (!response.ok) {
      await supabaseAdmin.from("ai_model_runs").insert({
        aoi_id: aoiId,
        provider: "hugging_face",
        model_name: model,
        task: "biomass_inference",
        status: "failed",
        input_summary: { has_chip_url: Boolean(chipUrl), has_features: Boolean(features) },
        output: {},
        error: output?.error || `Hugging Face request failed with ${response.status}`,
        completed_at: new Date().toISOString(),
      });
      return fail(output?.error || "Hugging Face biomass inference failed", response.status);
    }

    await supabaseAdmin.from("ai_model_runs").insert({
      aoi_id: aoiId,
      provider: "hugging_face",
      model_name: model,
      task: "biomass_inference",
      status: "succeeded",
      input_summary: { has_chip_url: Boolean(chipUrl), has_features: Boolean(features) },
      output,
      completed_at: new Date().toISOString(),
    });
    return ok({
      status: "succeeded",
      model,
      output,
      caveat: "Treat this as an additional AGB model layer, not the sole carbon estimate.",
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "hf-biomass failed", 500);
  }
}

Deno.serve(withCors(handler));

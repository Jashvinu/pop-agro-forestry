import { readFileSync } from "node:fs";

const SITES = ["mataka", "masinde", "limera", "wataka", "sanje", "welcome-jheel"];

function loadEnv(file) {
  try {
    const text = readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] ||= value;
    }
  } catch {
    // Optional local env file.
  }
}

loadEnv(".env");
loadEnv(".env.local");

const supabaseUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !key) {
  throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/VITE_SUPABASE_PUBLISHABLE_KEY are required");
}

const baseUrl = `${supabaseUrl}/functions/v1`;
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const failures = [];
let checked = 0;

async function get(path) {
  const response = await fetch(`${baseUrl}${path}`, { headers });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok && body?.success !== false, body };
}

function assert(condition, label, detail) {
  checked += 1;
  if (!condition) failures.push(`${label}: ${detail}`);
}

for (const site of SITES) {
  const result = await get(`/predictions?siteId=${site}&verify=${Date.now()}`);
  assert(result.ok, `${site} predictions ok`, `status=${result.status} body=${JSON.stringify(result.body).slice(0, 300)}`);
  const body = result.body;
  assert(["succeeded", "unpromoted", "unavailable", "failed"].includes(body.status), `${site} prediction status`, body.status);
  assert(body.targetMetric === "greenness", `${site} target metric`, body.targetMetric);
  assert(Array.isArray(body.measured), `${site} measured series`, typeof body.measured);
  assert(Array.isArray(body.forecasts), `${site} forecast series`, typeof body.forecasts);
  assert(Array.isArray(body.backtests), `${site} backtests`, typeof body.backtests);
  assert(Array.isArray(body.guardrails) && body.guardrails.length >= 2, `${site} guardrails`, JSON.stringify(body.guardrails));
  assert(!JSON.stringify(body).includes("legacy-vercel-fallback"), `${site} no legacy report marker`, "legacy marker present");

  if (body.status === "unavailable") {
    assert(Array.isArray(body.unavailableReasons) && body.unavailableReasons.length > 0, `${site} unavailable reasons`, JSON.stringify(body.unavailableReasons));
  } else {
    assert(body.forecasts.length >= 1, `${site} forecast rows`, body.forecasts.length);
    assert(body.backtests.length >= 2, `${site} backtest rows`, body.backtests.length);
    assert(body.selectedModel === "seasonal_naive" || body.selectedModel === "trend_adjusted", `${site} selected model`, body.selectedModel);
  }
}

console.log(JSON.stringify({ ok: failures.length === 0, checked, sites: SITES.length }, null, 2));

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

import { readFileSync } from "node:fs";

const SITES = ["mataka", "masinde", "limera", "wataka", "sanje", "welcome-jheel"];
const GASES = ["NO2", "CO", "AER_AI"];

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

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !anonKey) {
  throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/VITE_SUPABASE_PUBLISHABLE_KEY are required");
}

const baseUrl = `${supabaseUrl.replace(/\/$/, "")}/functions/v1`;
const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
const failures = [];
let checked = 0;

async function get(path) {
  const startedAt = Date.now();
  const response = await fetch(`${baseUrl}${path}`, { headers });
  const body = await response.json().catch(() => ({}));
  return { path, status: response.status, ok: response.ok && body?.success !== false, body, ms: Date.now() - startedAt };
}

function assert(condition, label, detail) {
  checked += 1;
  if (!condition) failures.push(`${label}: ${detail}`);
}

async function assertTile(url, label) {
  const response = await fetch(url);
  const contentType = response.headers.get("content-type") || "";
  assert(response.ok && contentType.startsWith("image/"), label, `${response.status} ${contentType}`);
}

const verify = `verify=${Date.now()}`;
const health = await get(`/health?${verify}`);
assert(health.ok && health.body.ok === true, "health", `status=${health.status}`);

const overview = await get(`/overview?scope=sites&${verify}`);
assert(overview.ok, "overview ok", `status=${overview.status}`);
assert(Array.isArray(overview.body.sites) && overview.body.sites.length === SITES.length, "overview site count", overview.body.sites?.length);
assert(overview.body.totals?.siteCount === SITES.length, "overview totals siteCount", JSON.stringify(overview.body.totals));
assert(overview.body.totals?.dataReadyCount === SITES.length, "overview totals dataReadyCount", JSON.stringify(overview.body.totals));

for (const site of SITES) {
  const range = `siteId=${site}&start=2026-04-01&end=2026-05-01&${verify}`;

  const vegetation = await get(`/vegetation?${range}`);
  assert(vegetation.ok, `${site} vegetation`, `status=${vegetation.status}`);
  assert(
    vegetation.body.series?.kndvi?.points?.length === 1 &&
      vegetation.body.series?.ndvi?.points?.length === 1 &&
      vegetation.body.series?.evi?.points?.length === 1 &&
      vegetation.body.series?.ndre?.points?.length === 1 &&
      vegetation.body.series?.msavi2?.points?.length === 1 &&
      vegetation.body.series?.nbr?.points?.length === 1,
    `${site} vegetation shape`,
    JSON.stringify(vegetation.body.series),
  );
  assert(typeof vegetation.body.tileUrl === "string", `${site} vegetation tileUrl`, String(vegetation.body.tileUrl));
  if (typeof vegetation.body.tileUrl === "string") await assertTile(vegetation.body.tileUrl, `${site} vegetation tile image`);

  const sar = await get(`/sar?${range}`);
  assert(
    sar.ok &&
      sar.body.series?.vv?.points?.length === 1 &&
      sar.body.series?.vh?.points?.length === 1 &&
      sar.body.series?.dprvi?.points?.length === 1 &&
      sar.body.series?.crossRatio?.points?.length === 1,
    `${site} sar shape`,
    `status=${sar.status}`,
  );

  const biomass = await get(`/biomass?siteId=${site}&${verify}`);
  assert(
    biomass.ok &&
      ["bufferHectares", "agbMgPerHa", "totalAgbMg", "totalCMg", "tCO2e"].every((field) => typeof biomass.body[field] === "number") &&
      (site !== "welcome-jheel" ||
        (biomass.body.rootShootRatioMin === 0.25 &&
          biomass.body.rootShootRatioMax === 0.4 &&
          biomass.body.mrvTierLabel === "Tier 1 screening")),
    `${site} biomass shape`,
    `status=${biomass.status}`,
  );

  const climate = await get(`/climate?${range}`);
  assert(
    climate.ok &&
      climate.body.rainfall?.points?.length === 1 &&
      climate.body.lst?.points?.length === 1 &&
      climate.body.landsatLst?.points?.length === 1 &&
      climate.body.era5Temp?.points?.length === 1 &&
      climate.body.soilMoisture?.points?.length === 1 &&
      Array.isArray(climate.body.fires),
    `${site} climate shape`,
    `status=${climate.status}`,
  );

  const land = await get(`/land-context?siteId=${site}&${verify}`);
  assert(
    land.ok &&
      Array.isArray(land.body.worldCover) &&
      Array.isArray(land.body.forestLoss?.byYear) &&
      "covariates" in land.body &&
      Array.isArray(land.body.matchedControls),
    `${site} land-context shape`,
    `status=${land.status}`,
  );

  const predictions = await get(`/predictions?siteId=${site}&${verify}`);
  assert(
    predictions.ok &&
      predictions.body.targetMetric === "greenness" &&
      Array.isArray(predictions.body.measured) &&
      Array.isArray(predictions.body.forecasts) &&
      Array.isArray(predictions.body.backtests) &&
      (predictions.body.status !== "unavailable" || predictions.body.unavailableReasons?.length > 0),
    `${site} predictions shape`,
    `status=${predictions.status}`,
  );

  const report = await get(`/ai-report?siteId=${site}&refresh=1&${verify}`);
  assert(
    report.ok &&
      report.body.report?.summary &&
      report.body.report?.source_snapshot?.latest_metrics?.greenness &&
      report.body.report?.report_json?.generated_by !== "legacy-vercel-fallback" &&
      report.body.report?.status !== "fallback",
    `${site} ai-report real source shape`,
    `status=${report.status}`,
  );

  for (const gas of GASES) {
    const air = await get(`/air-quality?${range}&gas=${gas}`);
    assert(
      air.ok && air.body.gas === gas && Array.isArray(air.body.series) && "pm" in air.body,
      `${site} air ${gas} shape`,
      `status=${air.status}`,
    );
  }
}

console.log(JSON.stringify({
  checked,
  failures: failures.length,
  overview: {
    sites: overview.body.sites?.map((site) => site.slug),
    totals: overview.body.totals,
  },
}, null, 2));

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

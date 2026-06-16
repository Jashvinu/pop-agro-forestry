import fs from "node:fs";

const envFile = [".env.local", ".env"].find((file) => fs.existsSync(file));

if (!envFile) {
  throw new Error("Missing .env.local or .env with Supabase frontend credentials.");
}

const env = Object.fromEntries(
  fs
    .readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.trim().startsWith("#"))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).replace(/^["']|["']$/g, "")];
    }),
);

const supabaseUrl = env.VITE_SUPABASE_URL?.replace(/\/$/, "");
const supabaseKey = env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/VITE_SUPABASE_PUBLISHABLE_KEY.");
}

const baseUrl = `${supabaseUrl}/functions/v1`;
const headers = {
  apikey: supabaseKey,
  Authorization: `Bearer ${supabaseKey}`,
};
const verify = Date.now();
const sites = ["mataka", "masinde", "limera", "wataka", "sanje", "welcome-jheel"];
const gases = ["NO2", "CO", "AER_AI"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, init = {}) {
  const join = path.includes("?") ? "&" : "?";
  const response = await fetch(`${baseUrl}${path}${join}verify=${verify}`, {
    ...init,
    headers: {
      ...headers,
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function getJson(path) {
  const { response, body } = await request(path);
  if (!response.ok || body?.success === false) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

const summary = [];

const health = await getJson("/health");
assert(health.ok === true, "health.ok must be true");
summary.push({ endpoint: "health", ok: true });

const overview = await getJson("/overview?scope=sites");
assert(Array.isArray(overview.sites), "overview.sites must be an array");
assert(overview.sites.length === 6, "overview must return exactly six seeded sites");
assert(overview.totals?.siteCount === 6, "overview.totals.siteCount must be six");
assert(!overview.sites.some((site) => String(site.slug).startsWith("example-")), "overview must exclude custom AOIs");
summary.push({ endpoint: "overview", sites: overview.sites.length });

for (const site of sites) {
  const vegetation = await getJson(`/vegetation?siteId=${site}&start=2026-04-01&end=2026-05-01`);
  assert(vegetation.label, `${site} vegetation label missing`);
  assert(Array.isArray(vegetation.series?.kndvi?.points), `${site} vegetation kNDVI points missing`);
  assert(Array.isArray(vegetation.series?.ndvi?.points), `${site} vegetation NDVI points missing`);
  assert(Array.isArray(vegetation.series?.evi?.points), `${site} vegetation EVI points missing`);
  assert(Array.isArray(vegetation.series?.ndre?.points), `${site} vegetation NDRE points missing`);
  assert(Array.isArray(vegetation.series?.msavi2?.points), `${site} vegetation MSAVI2 points missing`);
  assert(Array.isArray(vegetation.series?.nbr?.points), `${site} vegetation NBR points missing`);

  const sar = await getJson(`/sar?siteId=${site}&start=2026-04-01&end=2026-05-01`);
  assert(Array.isArray(sar.series?.vv?.points), `${site} SAR VV points missing`);
  assert(Array.isArray(sar.series?.vh?.points), `${site} SAR VH points missing`);
  assert(Array.isArray(sar.series?.dprvi?.points), `${site} SAR DpRVI points missing`);
  assert(Array.isArray(sar.series?.crossRatio?.points), `${site} SAR crossRatio points missing`);

  const biomass = await getJson(`/biomass?siteId=${site}`);
  assert(typeof biomass.tCO2e === "number", `${site} biomass tCO2e missing`);
  assert(typeof biomass.source === "string", `${site} biomass source missing`);
  assert(!/ESA CCI/i.test(`${biomass.source} ${biomass.methodNote}`), `${site} biomass should not mention ESA CCI`);
  if (site === "welcome-jheel") {
    assert(biomass.rootShootRatioMin === 0.25, "Delhi biomass rootShootRatioMin should be 0.25");
    assert(biomass.rootShootRatioMax === 0.4, "Delhi biomass rootShootRatioMax should be 0.40");
    assert(biomass.mrvTierLabel === "Tier 1 screening", "Delhi biomass should be labelled as Tier 1 screening");
    assert(
      biomass.tCO2eMin > biomass.aboveGroundCo2eT && biomass.tCO2eMax > biomass.tCO2eMin,
      "Delhi biomass should include a root-inclusive CO2e range",
    );
  }

  for (const gas of gases) {
    const air = await getJson(`/air-quality?siteId=${site}&gas=${gas}&start=2026-04-01&end=2026-05-01`);
    assert(air.gas === gas, `${site} air-quality gas mismatch for ${gas}`);
    assert(Array.isArray(air.series), `${site} air-quality series missing for ${gas}`);
  }

  const climate = await getJson(`/climate?siteId=${site}&start=2026-04-01&end=2026-05-01`);
  assert(Array.isArray(climate.rainfall?.points), `${site} rainfall points missing`);
  assert(Array.isArray(climate.lst?.points), `${site} LST points missing`);
  assert(Array.isArray(climate.landsatLst?.points), `${site} Landsat LST points missing`);
  assert(Array.isArray(climate.era5Temp?.points), `${site} ERA5 temperature points missing`);
  assert(Array.isArray(climate.soilMoisture?.points), `${site} soil moisture points missing`);
  assert(Array.isArray(climate.fires), `${site} fires array missing`);

  const land = await getJson(`/land-context?siteId=${site}`);
  assert(Array.isArray(land.worldCover), `${site} worldCover missing`);
  assert(Array.isArray(land.forestLoss?.byYear), `${site} forest loss byYear missing`);
  assert("baselineNdvi2020" in land, `${site} baselineNdvi2020 missing`);
  assert("covariates" in land, `${site} covariates property missing`);
  assert(Array.isArray(land.matchedControls), `${site} matchedControls must be an array`);

  const predictions = await getJson(`/predictions?siteId=${site}`);
  assert(predictions.targetMetric === "greenness", `${site} prediction target must be greenness`);
  assert(["succeeded", "unpromoted", "unavailable", "failed"].includes(predictions.status), `${site} prediction status invalid`);
  assert(Array.isArray(predictions.measured), `${site} prediction measured series missing`);
  assert(Array.isArray(predictions.forecasts), `${site} prediction forecasts missing`);
  assert(Array.isArray(predictions.backtests), `${site} prediction backtests missing`);
  if (predictions.status === "unavailable") {
    assert(predictions.unavailableReasons?.length, `${site} unavailable predictions must explain why`);
  } else {
    assert(predictions.forecasts.length >= 1, `${site} prediction forecasts must include horizon rows`);
    assert(predictions.backtests.length >= 2, `${site} prediction backtests must include baseline comparisons`);
  }

  const aiReport = await getJson(`/ai-report?siteId=${site}&refresh=1`);
  assert(aiReport.report?.summary, `${site} AI report summary missing`);
  assert(aiReport.report?.source_snapshot?.latest_metrics?.greenness, `${site} AI report must include real greenness source snapshot`);
  assert(aiReport.report?.report_json?.generated_by !== "legacy-vercel-fallback", `${site} AI report must not use legacy fallback`);
  assert(aiReport.report?.status !== "fallback", `${site} AI report must not use fallback status`);

  summary.push({ site, ok: true });
}

const invalidRegistration = await request("/register-aoi", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Invalid test" }),
});
assert(invalidRegistration.response.status === 400, "register-aoi invalid geometry must return 400");
summary.push({ endpoint: "register-aoi invalid input", status: 400 });

console.log(JSON.stringify({ ok: true, checked: summary.length, summary }, null, 2));

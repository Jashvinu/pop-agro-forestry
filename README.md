# POP Agroforestry Dashboard

Satellite-backed MRV (Monitoring, Reporting, Verification) dashboard for POP Movement's Attenborough Forest sites in Malawi, Zambia, and India.

The 6 site coordinates come from POP's live Google My Maps KML feed (`mid=1ifC34ZRsDKDtbCt_OGUI2AG3DBU2JDE`). Supabase is now the only runtime backend: Postgres/PostGIS stores AOIs, cached metric rows, prediction runs, and map frames; Edge Functions serve the frontend-shaped API and run Earth Engine-backed jobs.

## Backend status

Supabase project: `POP` (`nbbtixgngglvgwwqrrin`).

Done:

- Public endpoints are live and frontend-shaped: `health`, `overview`, `vegetation`, `sar`,
  `biomass`, `air-quality`, `climate`, `land-context`, `predictions`, `field-logs`, and
  `ai-report`.
- Custom AOI registration is live through `register-aoi`.
- The frontend now has two public demo views: `/` is the read-only stakeholder impact dashboard,
  and `/captain` is the editable captain workspace for polygons and field visit logs.
- 2020-present numeric metric backfill is complete for the six seeded sites and current custom AOIs.
- Prediction storage and batch compute support seasonal-naive versus trend-adjusted kNDVI forecasts with rolling-origin backtests.
- Current map-frame/image output is working; smoke tests fetch image URLs successfully.
- Worker cron is running through Supabase `processing_jobs`.

Not done yet:

- Full historical map-frame backfill can still take time because each PNG requires Earth Engine thumbnail rendering plus Supabase Storage upload.
- React time-slider UI and direct `map_frames` table reads are reserved for the next map phase.
- PM2.5/PM10, tree-count/canopy-height detection, auth-gated private AOIs, PDF report export,
  and survival-rate/additionality remain reserved because they need additional data sources,
  product decisions, or POP field data.

## Stack

- Vite + React 18 + TypeScript, Tailwind + shadcn/ui
- Leaflet (react-leaflet) for the map, Recharts for charts
- @tanstack/react-query for client-side cache
- Supabase Postgres/PostGIS, Storage, pg_cron, and Edge Functions for the backend pipeline
- `@google/earthengine` inside Supabase Edge Functions with service-account auth

## Data layers

| Layer | GEE/source collection | Supabase Function |
| --- | --- | --- |
| Optical indices | `COPERNICUS/S2_SR_HARMONIZED` | `vegetation` |
| Overview rollup | Supabase `aoi_summary` + cached facts | `overview` |
| SAR backscatter | `COPERNICUS/S1_GRD` | `sar` |
| Biomass / carbon | `LARSE/GEDI/GEDI04_A_002_MONTHLY`, `NASA/ORNL/biomass_carbon_density/v1` source fallback | `biomass` |
| Air quality | `COPERNICUS/S5P/OFFL/L3_{NO2,CO,AER_AI}` | `air-quality` |
| Climate | `UCSB-CHG/CHIRPS/DAILY`, `MODIS/061/MOD11A2`, `ECMWF/ERA5_LAND/MONTHLY_AGGR`, `MODIS/061/MOD14A2` | `climate` |
| Land context | `ESA/WorldCover/v200`, `UMD/hansen/global_forest_change_2023_v1_11` | `land-context` |
| Predictive MRV | Supabase cached `metric_snapshots` and rolling backtests | `predictions` |
| Field logs | Captain-submitted visit notes and optional photos | `field-logs` |

## Local dev

```bash
npm install
cp env.example .env.local
# set VITE_SUPABASE_URL=https://nbbtixgngglvgwwqrrin.supabase.co
# set VITE_SUPABASE_ANON_KEY=<anon or publishable key>
npm run dev
```

Vite prints the localhost URL, usually `http://localhost:5173`. If the Supabase frontend env vars are missing, the app fails closed with a configuration error instead of routing to another backend.

For local Supabase Function development, use Supabase CLI with a server-side env file:

```bash
supabase functions serve --env-file .env.local
```

## Firebase Hosting

This repo is configured to deploy the static Vite build to the dedicated Firebase
Hosting site `pop-agro-forestry` in the `farmview-1uako` Firebase project.

```bash
npm run firebase:deploy
```

Firebase Hosting serves the frontend from `dist/`. Runtime metrics are fetched
from Supabase Functions when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
or `VITE_SUPABASE_PUBLISHABLE_KEY` are set before `npm run build`.

## Smoke tests

```bash
npm run verify:supabase-only
npm run verify:no-fake-data
npm run verify:predictions
npm run verify:live-api
npm run smoke:supabase
npm run type-check
npm run build
deno check --config supabase/functions/deno.json $(find supabase/functions -maxdepth 2 -name index.ts | sort)
```

Example direct checks:

```bash
curl "$VITE_SUPABASE_URL/functions/v1/health" \
  -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY"

curl "$VITE_SUPABASE_URL/functions/v1/vegetation?siteId=mataka&start=2024-01-01&end=2024-02-01" \
  -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY"

curl "$VITE_SUPABASE_URL/functions/v1/predictions?siteId=mataka" \
  -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY"
```

Expected sanity:

- Delhi NO2 shows a 2020 COVID dip and post-2022 rebound.
- The four Malawi sites show clear wet-season (Dec-Apr) NDVI/kNDVI peaks.
- Sanje WorldCover is dominated by cropland/grassland, flagging the website-vs-map narrative conflict.
- GEDI/NASA ORNL biomass values cluster across the four Machinga pins.
- Prediction responses either include forecast/backtest rows or an explicit unavailable state with reasons.

## Caveats

- Biomass numbers are standing biomass at the AOI, not "CO2 added by POP." A real additionality estimate needs at-planting and current ground inventory.
- ESA CCI biomass was planned originally, but the deployed service account could not access the expected Earth Engine asset during verification. The backend uses GEDI where available and a NASA ORNL biomass carbon density source fallback.
- Sanje (Zambia) coordinate from the KML is in central Zambia, not Lusaka where most of POP Zambia's reported activities occurred. Open question for POP.
- Air-quality buffers are widened to 5 km because Sentinel-5P pixels are around 7 km; per-site values are regional context, not point measurements.
- Forecasts are screening signals only. They do not claim tree survival, verified removals, or POP-attributable additionality.
- v1 has no user auth layer. Public reads are enabled; public demo writes go through Supabase
  Functions for custom AOI registration and captain field logs. Field logs are ground context,
  not verified survival, removals, or additionality.

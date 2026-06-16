# AGENTS.md — POP Agroforestry Dashboard

Project context for future Codex sessions. Read this first.

## What this is

A satellite-backed MRV (Monitoring, Reporting, Verification) dashboard for POP Movement's **Attenborough Forest** tree-planting initiative across **Malawi, Zambia, and India** (16,000-tree target, Aug 2023 – Feb 2024).

POP's public tracking is presentation-grade — a single Google My Maps layer with 6 pinned sites, basic KPI tiles per country, no satellite verification, no biomass/carbon estimate, no air-quality data, no published survival rate. This dashboard fills that gap with a Supabase-backed cache of Earth Engine metrics, prediction rows, and map frames. Supabase Functions are the only runtime backend.

It is **also** a public credibility statement for wrkFarm's traceability stack — sits two layers above POP's existing tracking.

## The 6 sites (from POP's live KML)

KML source: `https://www.google.com/maps/d/viewer?mid=1ifC34ZRsDKDtbCt_OGUI2AG3DBU2JDE`

| ID | Name | Country | Lat | Lon |
|---|---|---|---|---|
| `mataka` | Mataka | Malawi (Machinga) | -15.0456801 | 35.5141909 |
| `masinde` | Masinde | Malawi (Machinga) | -15.0463662 | 35.5177218 |
| `limera` | Limera | Malawi (Machinga) | -15.0736882 | 35.4631627 |
| `wataka` | Wataka Primary | Malawi (Machinga) | -15.0749518 | 35.4970456 |
| `sanje` | Sanje | Zambia (central) | -15.0602778 | 27.1133333 |
| `welcome-jheel` | Welcome Jheel Park | Delhi NCR (NE) | 28.6738745 | 77.2781766 |

Single source of truth for app labels/coordinates: `src/data/sites.ts` (frontend) and the Supabase `aois` seed rows. Default AOI = 500 m circular buffer per site (400 m for the dense Delhi pin). Climate/air-quality endpoints widen the buffer to 5 km to match coarse pixel sizes.

**Known data caveats** (flagged in `README.md` and footer):
- The Sanje (Zambia) pin sits in central Zambia, **not** Lusaka where POP's reported activities (Ranchdale agroecology, Lusaka schools) take place. Open question for POP.
- The Delhi pin is in northeast Delhi (Seelampur/Shahdara) — single site for the 4,000-tree NCR target.
- The 4 Malawi pins cluster within ~6 km, so biomass numbers should be in a similar range.

## Decisions locked with the user

1. **Standalone Vite/React app** in `POP_Agro_Forestry/`, reusing the GEE pipeline patterns from `../sentinel-agro-insight-1`.
2. **Metric groups**: Vegetation + Biomass/Carbon, Sentinel-1 SAR, Air Quality, Climate & Land Context.
3. **Cadence**: 2020 → present, monthly composites, precomputed and refreshed through Supabase `processing_jobs`.
4. **GEE auth**: reuse the existing wrkFarm service account from Supabase Edge Function secrets.
5. **Runtime API**: `src/services/api.ts` requires `VITE_SUPABASE_URL` plus `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY` and calls Supabase Functions directly. Missing config fails closed.

## Architecture

**Frontend**: Vite + React 18 + TypeScript, Tailwind + shadcn/ui, Leaflet (react-leaflet) for the map, Recharts for charts, @tanstack/react-query for caching.

**Backend**: Supabase Postgres/PostGIS, Storage, `pg_cron`/`pg_net`, and Edge Functions using `npm:@google/earthengine` with service-account auth. Public read endpoints serve cached frontend-shaped JSON; worker functions compute metrics, render map-frame PNGs, and refresh summaries.

**Predictive MRV**: `prediction_runs`, `prediction_series`, `prediction_backtests`, and `prediction_monitoring` store Supabase-native kNDVI forecasts. `processing_jobs` supports `job_type = 'predictions'`; compute happens by importing shared code inside `run-jobs`, not by calling another Edge Function.

Current live status: endpoints are working; numeric 2020-present backfill is complete; historical map-frame backfill is still draining through `processing_jobs` because each frame needs Earth Engine thumbnail rendering plus Storage upload. Full details live in `backend_plan.md`.

### AOI model (important)

Every metric endpoint resolves its **area of interest** from Supabase `aois`:
- **Registered site** — GET `?siteId=…` → seeded AOI row.
- **Custom polygon** — frontend calls `register-aoi` once, caches the generated slug locally, then reads the cached endpoint rows by that slug.

On the frontend this is the `AoiRef` discriminated union (`src/types/aoi.ts`): `{ kind: "site", siteId }` or `{ kind: "polygon", id, geometry, name? }`. The `useXxx` hooks in `src/services/api.ts` call Supabase Functions directly. Metric panels take an `AoiContext` so the **same seven MRV panels render for both site pages and the Captain Workspace page**.

## Data layers (all via Earth Engine)

| Layer | Collection | Endpoint |
|---|---|---|
| Optical indices | `COPERNICUS/S2_SR_HARMONIZED` | `vegetation` |
| SAR backscatter | `COPERNICUS/S1_GRD` | `sar` |
| Biomass/carbon | `LARSE/GEDI/GEDI04_A_002_MONTHLY` + `NASA/ORNL/biomass_carbon_density/v1` source fallback | `biomass` |
| Air quality | `COPERNICUS/S5P/OFFL/L3_{NO2,CO,AER_AI}` | `air-quality` |
| Rainfall | `UCSB-CHG/CHIRPS/DAILY` | `climate` |
| LST | `MODIS/061/MOD11A2` | `climate` |
| Fire | `MODIS/061/MOD14A2` | `climate` |
| Reanalysis | `ECMWF/ERA5_LAND/MONTHLY_AGGR` | `climate` |
| Land cover | `ESA/WorldCover/v200` | `land-context` |
| Forest loss | `UMD/hansen/global_forest_change_2023_v1_11` | `land-context` |
| Predictive MRV | Supabase cached `metric_snapshots` + rolling backtests | `predictions` |

## File map

### Frontend (`src/`)
```
src/
├── App.tsx                  router (/ + /sites/:siteId + /captain; /draw redirects)
├── main.tsx                 react-query provider + BrowserRouter
├── index.css                Tailwind + CSS variables (light/dark)
├── vite-env.d.ts
├── data/sites.ts            6 sites + 3 chapters (source of truth)
├── types/metrics.ts         response shapes for all endpoints
├── types/aoi.ts             AoiRef discriminated union + AoiContext
├── lib/utils.ts             cn() helper
├── services/
│   ├── api.ts               react-query hooks (Supabase Functions only; registers polygons)
│   └── polygonStore.ts      localStorage CRUD for drawn polygons
├── components/
│   ├── layout/AppShell.tsx           header nav (Stakeholder dashboard / Captain workspace)
│   ├── ui/                           shadcn primitives: button, card, tabs, tooltip, badge, separator, skeleton, input
│   └── features/
│       ├── SiteMap.tsx               Leaflet map, CircleMarker per site, optional buffer Circle
│       ├── PolygonDraw.tsx           Leaflet click-to-draw map (vertices, polyline, polygon, fly-to)
│       ├── KpiTile.tsx               reusable KPI card with optional Δ + Info tooltip
│       ├── TimeSeriesChart.tsx       Recharts line chart shared by all panels
│       ├── AggregateKpis.tsx         parallel-fetch biomass + veg across all 6 sites for Overview roll-up
│       ├── VegetationPanel.tsx       baseline NDVI / current NDVI / Δ / NDVI+EVI+NDRE chart
│       ├── BiomassPanel.tsx          AGB Mg/ha, area ha, total Mg, tCO₂e, method note
│       ├── SarPanel.tsx              VV/VH dB chart
│       ├── AirQualityPanel.tsx       NO₂/CO/Aerosol toggle, S5P chart
│       ├── ClimatePanel.tsx          CHIRPS bar, MODIS LST + ERA5 lines, soil moisture
│       ├── LandContextPanel.tsx      WorldCover histogram + Hansen loss by year + 2020 NDVI baseline
│       ├── PredictiveMrvPanel.tsx    kNDVI forecasts + rolling backtests + monitoring
│       └── FieldVisitPanel.tsx       captain visit logs + optional photos, labelled field-reported
│   (all MRV panels take `aoi: AoiContext` — work for sites and custom polygons)
└── pages/
    ├── Overview.tsx         read-only stakeholder impact dashboard + evidence story
    ├── SiteDetail.tsx       site header + map snippet + 6 tabs
    ├── DrawArea.tsx         /captain — draw polygons, submit field logs, run MRV panels
    └── NotFound.tsx
```

### Supabase backend (`supabase/`)
```
supabase/
├── migrations/              schema, RLS, seed data, cron, queue functions
└── functions/
    ├── _shared/             auth, DB client, response/cors, Earth Engine metrics, queue helpers
    ├── health               DB + Earth Engine health
    ├── overview             frontend-shaped overview rollup
    ├── vegetation           NDVI/EVI/NDRE series + latest tile URL
    ├── sar                  VV/VH backscatter
    ├── biomass              GEDI + NASA ORNL fallback carbon context
    ├── air-quality          Sentinel-5P NO2/CO/AER_AI
    ├── climate              CHIRPS + LST + ERA5 + fire activity
    ├── land-context         WorldCover + Hansen loss + baseline NDVI
    ├── predictions          kNDVI forecasts, risk labels, rolling backtests
    ├── register-aoi         custom polygon insert + backfill enqueue
    ├── run-jobs             time-boxed queue worker
    ├── compute-metrics      service-role metric compute entrypoint
    ├── render-map-frames    service-role PNG frame renderer
    ├── compute-context      service-role context compute entrypoint
    ├── enqueue-monthly      monthly maintenance enqueue
    └── refresh-summary      summary refresh
```

### Config
- `package.json`, `vite.config.ts`, `tsconfig.json` (+ app/node), `tailwind.config.ts`, `postcss.config.js`, `components.json`, `eslint.config.js`, `env.example`, `.gitignore`, `README.md`

## Conventions

- **Path alias**: `@/*` → `src/*` (Vite + tsconfig).
- **TS strictness**: matches sentinel-agro-insight-1 — `strict: false`, `noImplicitAny: false`, `strictNullChecks: false`. Don't tighten without checking with the user.
- **GEE band naming**: index calculations stay inside the `INDEX_CALCULATORS` style from wrkFarm (NDVI = `(B8 - B4) / (B8 + B4)`, NDRE uses B5, EVI is the standard 3-band expression).
- **Caching**: each endpoint sets `Cache-Control: public, s-maxage=…` matched to update cadence — daily for vegetation/SAR/air/climate, weekly for biomass/land-context.
- **Empty-collection handling**: use `ee.Algorithms.If(col.size().eq(0), <masked-empty-image>, col.mean())` so months without imagery return null rather than throwing.
- **Buffers**: vegetation/SAR/biomass use the site's native buffer (400–500 m). Climate/air-quality widen to 5 km. Hansen loss uses the 5 km ring.

## Reused from `../sentinel-agro-insight-1`

These were copied with light adaptation rather than rewritten — keep them in sync if upstream changes:
- `supabase/functions/_shared/earth-engine.ts` (service-account auth pattern, evaluate/getMapId helpers)
- `supabase/functions/_shared/cors.ts`
- `supabase/functions/_shared/response.ts`
- shadcn primitives (`button`, `card`, `tabs`, `tooltip`, `badge`, `separator`, `skeleton`)
- `src/lib/utils.ts` (cn helper)
- tsconfig shape, vite config shape, Tailwind theme

## How to run

```bash
npm install
cp env.example .env.local        # include VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
npm run dev                      # Vite prints the local URL, usually http://localhost:5173
```

## Smoke tests (run from README)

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

Sanity checks:
- Delhi NO₂ → visible 2020 COVID dip + post-2022 rebound.
- Malawi sites → NDVI Dec–Apr wet-season peak.
- Sanje WorldCover → cropland/grassland dominant (flags the website-vs-map narrative conflict).
- 4 Malawi pins → biomass values in similar range.
- Supabase queue → `processing_jobs` has `0` `error` rows and no stale `running` jobs.

## Implementation history

Plan file: `/Users/jashvinuyeshwanth/.Codex/plans/let-me-try-steady-pixel.md`

Tasks shipped in order:
1. ✅ Scaffold project (package.json, configs, shadcn primitives, AppShell, router)
2. ✅ Site registry + Overview Leaflet map with all 6 pins
3. ✅ Port Earth Engine helper patterns into Supabase shared functions + `health`
4. ✅ Vegetation API + VegetationPanel + SiteDetail vegetation tab (first vertical slice)
5. ✅ Remaining endpoints + panels: sar, biomass, air-quality, climate, land-context
6. ✅ Overview aggregate KPIs (parallel-fetch all 6 sites)
7. ✅ Polish: skeletons, error states, source citations footer, ESLint config, README
8. ✅ Supabase backend: schema/RLS/storage/cron, Edge Functions, frontend compatibility layer, live endpoint verification
9. ✅ Numeric 2020-present backfill for seeded sites/current custom AOI
10. ✅ Supabase-only runtime cleanup: removed old local API surface and fail closed on missing Supabase config
11. ✅ Predictive MRV MVP: prediction tables, batch job type, `predictions` Function, and Predictive MRV tab
12. ⏳ Historical map-frame backfill is still draining in Supabase cron

## Out of scope for v1 (do not silently add)

- React time-slider UI and direct `map_frames` table reads; backend rows/images are being populated first
- Per-tree QR / blockchain (POP doesn't have this either)
- Survival-rate ground truth — needs POP partnership
- External forecasting foundation models / Python MLOps — possible phase 2 after the Supabase-native baseline is validated
- Auth/private AOIs — v1 has public reads plus public demo writes for custom AOI registration and field logs, but no user auth layer
- PM2.5/PM10 — reserved, not currently ingested
- Biomass "additionality" / "carbon added by POP" — needs at-planting + current ground inventory; current numbers are **standing** biomass only

## Open questions for POP

1. Sanje (Zambia) KML pin vs. Lusaka activity narrative — which is authoritative?
2. Are there additional sites not in the public KML? The Zambia chapter reports 22 activities at ~11 schools, but only 1 pin in Zambia.
3. Any survival-rate or tree-count ground truth they'd be willing to share?

## When extending

- Adding a new metric → update Supabase metric catalog/compute logic, endpoint response types in `src/types/metrics.ts`, hooks in `src/services/api.ts`, and the relevant panel/tab in **both** `SiteDetail.tsx` and `DrawArea.tsx`.
- Adding a new site → update `src/data/sites.ts` and the Supabase seed/migration rows. Don't let them drift.
- Keep `src/services/api.ts` Supabase-only. Missing Supabase env vars should fail closed, not switch backend modes.
- Climate / air-quality / land-context widen the AOI with a 5 km buffer so custom polygons work with coarse products.
- Custom polygons are persisted in Supabase through `register-aoi`, with the generated slug cached in browser `localStorage`.
- Captain field logs go through the `field-logs` Supabase Function and must stay labelled as field-reported, not verified survival/additionality/carbon-removal evidence.

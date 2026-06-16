# POP Agroforestry Dashboard Explanation

This project is a Supabase-backed satellite MRV dashboard for POP Movement's Attenborough Forest work across Malawi, Zambia, and India. It turns POP's public six-pin map into a richer evidence surface: vegetation, radar structure, biomass/carbon context, air quality, climate, land context, AI/reporting summaries, and now predictive MRV.

Supabase is the only runtime backend. The React app calls Supabase Edge Functions directly through `src/services/api.ts`; if `VITE_SUPABASE_URL` and a frontend Supabase key are missing, the app fails closed with a configuration error.

## What The App Shows

- **Stakeholder dashboard**: a read-only impact story with POP-reported activity, satellite-observed conditions, field-reported logs, caveats, the six site pins, and country/chapter context.
- **Site pages**: seven MRV tabs for each fixed site: Vegetation, Biomass & Carbon, Radar, Air Quality, Climate, Land Context, Predictive MRV, and AI MRV.
- **Captain workspace**: a custom polygon and visit-log workflow that registers the AOI in Supabase, caches the generated slug locally, stores field-reported logs/photos through `field-logs`, and runs the same MRV panels on the custom area.

The dashboard is intentionally claim-bounded. It can show screening evidence, standing biomass context, forecast risk, and matched-control readiness. It does not verify tree survival, count individual young trees, or claim POP-attributable carbon removals without field/plot evidence.

## Runtime Architecture

```mermaid
flowchart LR
  React["Vite React app"] --> Functions["Supabase Edge Functions"]
  Functions --> Postgres["Postgres/PostGIS cached rows"]
  Functions --> Storage["Supabase Storage map frames"]
  Jobs["pg_cron + processing_jobs"] --> RunJobs["run-jobs"]
  RunJobs --> GEE["Google Earth Engine"]
  RunJobs --> Postgres
  RunJobs --> Storage
```

The important runtime rule is simple: the frontend never switches backend modes. It calls `<VITE_SUPABASE_URL>/functions/v1/<function-name>` with the anon or publishable key.

## Data Model

Core AOI, field, and metric tables:

- `aois`, `aoi_api`, and `chapters` define the six fixed sites and custom polygons.
- `field_visits` stores captain visit logs, optional photo metadata, maintenance notes, observed counts, and risk flags as field-reported evidence.
- `metric_catalog` names metrics and controls display metadata.
- `metric_snapshots` stores monthly AOI/metric values from 2020 onward.
- `map_frames` stores rendered PNG map frames in Supabase Storage.
- `biomass_estimates`, `land_cover`, `forest_loss`, `aoi_covariates`, and `matched_control_candidates` store slower context and control-readiness data.

Predictive MRV tables:

- `prediction_runs` records one forecast batch per AOI/target/input month.
- `prediction_series` stores 30-day and 90-day forecast rows, intervals, anomaly values, and risk labels.
- `prediction_backtests` stores rolling-origin validation for seasonal-naive and trend-adjusted models.
- `prediction_monitoring` stores input freshness, missingness, drift, quality, and unavailable reasons.

AI/reporting tables:

- `ai_model_runs` records Gemini, Hugging Face, Earth Engine, and local/rules-based model attempts.
- `ai_site_reports` stores generated or rules-based MRV report snapshots.

All newly exposed public tables use explicit grants plus RLS. Public reads are allowed only for public AOIs; service-role writes happen inside Edge Functions and workers.

## Edge Functions

Public frontend-shaped functions:

- `health`
- `overview`
- `vegetation`
- `sar`
- `biomass`
- `air-quality`
- `climate`
- `land-context`
- `predictions`
- `ai-report`
- `register-aoi`

Worker/service-role functions:

- `run-jobs`
- `compute-metrics`
- `render-map-frames`
- `compute-context`
- `enqueue-monthly`
- `refresh-summary`
- `hf-biomass`

`run-jobs` imports shared compute modules directly. Prediction compute does not call another Edge Function, which avoids nested function-call rate limits and keeps queue work bounded.

## Predictive MRV MVP

The first predictive target is `greenness`/kNDVI. The batch job compares:

- `seasonal_naive`: same-month historical expectation.
- `trend_adjusted`: seasonal expectation plus recent local trend.

The trend-adjusted model is promoted only if rolling-origin backtests beat seasonal naive. If it does not beat the baseline, the run is marked `unpromoted`; the UI still shows the forecast rows for transparency, but risk is not promoted for operational use.

The Predictive MRV panel shows:

- measured kNDVI history,
- forecast line,
- seasonal expectation,
- 95% interval band,
- 30-day and 90-day horizon rows,
- risk label or unavailable state,
- validation metrics,
- input freshness/quality,
- claim-boundary text.

## Local Development

```bash
npm install
cp env.example .env.local
# set VITE_SUPABASE_URL=https://nbbtixgngglvgwwqrrin.supabase.co
# set VITE_SUPABASE_ANON_KEY=<anon or publishable key>
npm run dev
```

For local Edge Function development:

```bash
supabase functions serve --env-file .env.local
```

## Verification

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

## Caveats

- Biomass is a standing-stock screening estimate, not verified net removals.
- NASA ORNL biomass carbon density remains a source fallback when the higher-preference biomass source is unavailable.
- The Sanje pin is in central Zambia, while POP's Zambia narrative mentions Lusaka activity. That remains an open POP data question.
- Forecasts are proxy forecasts over satellite greenness, not survival-rate or carbon-removal forecasts.

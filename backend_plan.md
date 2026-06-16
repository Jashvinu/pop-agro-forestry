# POP Agroforestry — Supabase Backend Plan

Backend implementation plan and runbook. The dedicated Supabase backend is now active in
the `POP` project (`nbbtixgngglvgwwqrrin`). Supabase Functions are the only runtime API
surface for the frontend. Direct table reads for the time-slider UI remain a frontend
follow-up.

---

## Context

The POP dashboard started with an on-demand demo backend that called Google Earth Engine
live on every page view. That worked for a demo but had three gaps to close:

1. **No persistence / no processing layer.** Every visit re-computes from scratch — slow,
   quota-hungry, and nothing accumulates. Supabase should *process and own* the data.
2. **No visual maps with a time slider.** We want to *see* how each site changed over
   time — a map that scrubs month by month from before planting to now.
3. **No precompute / scheduling.** Numbers should be ready instantly, refreshed on a schedule.

This plan moves the **entire backend into Supabase**: Postgres+PostGIS stores everything,
Edge Functions run Earth Engine, Storage holds the monthly map images, and `pg_cron`
schedules refreshes. Realtime publications are enabled for later UI subscriptions, but the
current frontend still reads through endpoint hooks.

## Current implementation status

As of 2026-05-20 01:12 UTC:

- Supabase project: `POP`, ref `nbbtixgngglvgwwqrrin`, URL
  `https://nbbtixgngglvgwwqrrin.supabase.co`.
- Schema, RLS, storage buckets, Vault-backed service-role invocation, cron schedules, and
  all planned Edge Functions are deployed.
- Public/frontend-shaped functions are active and verified: `overview`, `health`,
  `vegetation`, `sar`, `biomass`, `air-quality`, `climate`, and `land-context`.
- Internal worker functions are active: `register-aoi`, `run-jobs`, `compute-metrics`,
  `render-map-frames`, `compute-context`, `enqueue-monthly`, and `refresh-summary`.
- The frontend service layer requires `VITE_SUPABASE_URL` plus an anon or publishable key
  and calls Supabase Functions directly.
- 2020-present numeric metric backfill is complete for the six seeded sites and the current
  custom AOI: `metric_snapshots = 6,965` (`site_snapshot_rows = 5,970`).
- Context backfill is complete for seeded sites and the current custom AOI
  (`biomass_estimates`, `land_cover`, `forest_loss`, and summary refreshes).
- Map-frame rendering is running and writing Storage rows: `map_frame_rows = 120`
  (`site_map_frame_rows = 104`), with `0` `error` jobs and `0` stale `running` jobs.
- `run-jobs` caps each invocation at two jobs and `34` seconds; cron calls it every minute
  with a `45s` `pg_net` timeout so Earth Engine thumbnail/render work stays inside Edge
  runtime limits.
- Monthly maintenance enqueues only the current greenness frame used by the current
  frontend. Historical backfill and custom AOI backfill still enqueue all four planned map
  layers because those rows are needed for the time-slider feature.
- PM2.5/PM10 are reserved in `metric_catalog`, but the current air-quality endpoint serves
  Sentinel-5P `NO2`, `CO`, and `AER_AI`; `pm` is intentionally `null` until particulate
  ingestion is added.

### Done / not done / why

| Area | Status | Why / notes |
|---|---|---|
| Supabase project, schema, RLS, Storage, cron | Done | Deployed in `POP`; security advisors are clean. |
| Frontend-shaped read endpoints | Done | Live verifiers passed for all six sites and all endpoint shapes. |
| Custom AOI registration | Done | `register-aoi` inserts public custom polygons and enqueues processing jobs. |
| Numeric time-series backfill | Done | All site and current custom metric jobs are `done`; endpoints read cached rows. |
| Predictive MRV MVP | Done locally | New prediction tables/functions support Supabase-native kNDVI forecasts, risk labels, monitoring, and rolling backtests. |
| Current map tile output | Done | Current-month map frames are available and image URLs pass smoke checks. |
| Historical map-frame backfill | In progress | Rendering PNGs requires Earth Engine thumbnail generation plus Storage upload per AOI/month/layer; the queue is intentionally time-boxed to avoid Edge Function timeouts. |
| Time-slider frontend | Not done | The backend `map_frames` table and images are being prepared, but the React slider/direct table reads are still a separate frontend task. |
| PM2.5/PM10 | Not done | The endpoint currently covers Sentinel-5P gases only; particulate ingestion needs a separate CAMS/MERRA-2 implementation and product decision on coarse pixels. |
| Tree count / canopy-height detection | Not done | Metric is reserved for phase 2; no model/ground-truth validation has been added. |
| Auth/private AOIs | Not done | v1 has no user auth layer; reads are public, and demo writes go through Supabase Functions for custom AOI registration plus field logs. |
| Survival-rate/additionality | Not done | Requires POP field data: planted tree counts, survival observations, and at-planting biomass baseline. |

**Decisions:**
- **New dedicated Supabase project** for POP (separate from wrkFarm).
- **All Earth Engine compute runs through Supabase Edge Functions**. The previous local
  API runtime has been retired so missing Supabase config fails closed instead of switching
  backend modes.
- **Time-slider history: 2020 → present, one map frame per month** (~65 frames per layer).

---

## Plain-language metric names

The product avoids jargon. Every metric has a machine `metric_key` and a friendly
`display_name`. The dashboard only ever shows the friendly name + the plain description.

| Friendly name | What it tells the viewer | metric_key | Under the hood |
|---|---|---|---|
| **Greenness** | Overall plant health & leaf cover | `greenness` | NDVI (Sentinel-2) |
| **Canopy density** | How thick / full the canopy is | `canopy_density` | EVI (Sentinel-2) |
| **Leaf vigour** | Chlorophyll strength — early stress warning | `leaf_vigour` | NDRE (Sentinel-2) |
| **Plant moisture** | Water held in the vegetation | `plant_moisture` | NDMI (Sentinel-2) |
| **Canopy structure (radar)** | Physical bulk of vegetation — sees through cloud | `radar_structure` | Sentinel-1 VH |
| **Surface roughness (radar)** | Ground/canopy roughness — sees through cloud | `radar_surface` | Sentinel-1 VV |
| **Stored wood** | Above-ground woody mass per hectare | `biomass` | GEDI + NASA ORNL biomass carbon fallback |
| **Carbon locked away** | CO₂-equivalent held in that wood | `carbon_co2e` | biomass × 0.47 × 3.67 |
| **Traffic & combustion pollution** | Nitrogen-dioxide in the air | `pollution_no2` | Sentinel-5P NO₂ |
| **Carbon-monoxide pollution** | CO from burning / engines | `pollution_co` | Sentinel-5P CO |
| **Smoke & dust haze** | Airborne soot and dust | `haze_aerosol` | Sentinel-5P aerosol index |
| **Fine-dust pollution** | PM2.5 / PM10 small particles | `pm25`, `pm10` | CAMS / MERRA-2 |
| **Rainfall** | Monthly rain total | `rainfall` | CHIRPS |
| **Ground heat** | Land-surface temperature | `ground_heat` | MODIS LST |
| **Air temperature** | 2 m air temperature | `air_temp` | ERA5-Land |
| **Soil moisture** | Water in the topsoil | `soil_moisture` | ERA5-Land |
| **Fire activity** | Fire detections in/near the area | `fire_activity` | MODIS MOD14A2 |
| **Land-cover mix** | What the land is — trees, crops, built-up… | `land_cover` | ESA WorldCover |
| **Nearby forest loss** | Tree-cover loss in the surrounding 5 km | `forest_loss` | Hansen GFC |
| **Tree count & canopy cover** | Estimated trees and % canopy (phase 2) | `tree_count` | Canopy-height model |

`greenness`, `canopy_density`, `leaf_vigour`, `radar_structure` are **map layers**
(`has_map = true`) — these get a monthly image for the time slider. The rest are
chart-only numeric series.

---

## Architecture

```
                         ┌──────────────────────────────────────────┐
   Dashboard (React) ───▶ │  Supabase                                │
     supabase-js          │                                          │
        │   ▲             │  Postgres + PostGIS   ◀─ stores ──┐       │
        │   │ Realtime    │   aois, metric_snapshots,         │       │
        │   └─────────────┤   map_frames, biomass…            │       │
        │                 │                                   │       │
   reads cached rows      │  Edge Functions (Deno)            │       │
   + map-frame PNGs       │   run Earth Engine ───────────────┘       │
        │                 │   render monthly map PNGs ──▶ Storage     │
        ▼                 │                                          │
   Storage CDN  ◀─────────┤  pg_cron + pg_net  ─▶ invoke functions    │
   (map-frames)           │  Auth + RLS                               │
                          └─────────────────┬────────────────────────┘
                                            │  authenticates with
                                            ▼
                                   Google Earth Engine
                              (service account, in secrets)
```

Supabase is the **whole** backend — process, store, schedule, serve. The dashboard never
calls Earth Engine directly; it reads ready rows and ready images.

---

## Data points we collect (per area, per month)

For **every** area of interest (the 6 POP sites + any custom polygon), the pipeline records,
**for each month from Jan 2020 to now**:

**Vegetation & health** — greenness, canopy density, leaf vigour, plant moisture: monthly
mean, min, max, spread, how many clear satellite passes contributed, and a 0–1 quality score.

**Structure (radar, cloud-proof)** — radar canopy structure and surface roughness: monthly
mean in dB.

**Carbon** — stored wood (Mg/ha), total wood (Mg), carbon (Mg), CO₂-equivalent (tonnes),
area (ha), plus the method note. Recomputed when source datasets update (slow-changing).
Implementation note: the originally planned `ESA/CCI/BIOMASS/AGB/V4` Earth Engine asset was
not available to the deployed service account during verification, so the backend uses GEDI L4A
where available and falls back to the public `NASA/ORNL/biomass_carbon_density/v1` dataset.

**Air & pollution** — nitrogen-dioxide, carbon-monoxide, smoke/dust haze: monthly mean.
Fine-dust PM2.5/PM10 where the CAMS grid covers the area.

**Climate & weather** — rainfall total, ground heat, air temperature, soil moisture: monthly.
Fire activity: detections per year within 5 km.

**Land context** — land-cover mix (percentage of trees / crops / grass / built-up / water /
bare), nearby forest loss by year, and a 2020 dry-season greenness baseline.

**Derived rollups** — per area: latest greenness, greenness change vs the 2020 baseline,
total CO₂-equivalent, dominant land cover, total nearby forest loss, last-updated timestamp.

---

## Database schema

Migrations live in `POP_Agro_Forestry/supabase/migrations/`. Pattern reused from
`sentinel-agro-insight-1/supabase/migrations/` (PostGIS, per-entity/metric/date cache
tables, RLS).

**`0001_extensions.sql`** — `postgis`, `pg_cron`, `pg_net`.

**`0002_core.sql`**
```sql
create table chapters (
  id text primary key,                 -- 'MW' | 'ZM' | 'IN'
  name text not null,
  tree_target int, trees_reported int, activities int,
  summary text
);

create table aois (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  kind text not null check (kind in ('site','custom')),
  chapter_id text references chapters(id),
  geometry geometry(Polygon,4326) not null,   -- the analysis polygon
  center geometry(Point,4326),
  buffer_meters int,
  planting_date date,
  narrative text,
  is_public boolean not null default true,
  created_by uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index idx_aois_geometry on aois using gist(geometry);

create table metric_catalog (
  metric_key text primary key,
  display_name text not null,
  plain_description text not null,
  category text not null check (category in
    ('health','structure','carbon','air','climate','land')),
  unit text,
  good_direction text check (good_direction in ('up','down','neutral')),
  has_map boolean not null default false,
  cadence text not null default 'monthly',   -- monthly|seasonal|annual|static
  value_min numeric, value_max numeric,
  palette jsonb                              -- color ramp for maps & legend
);
```

**`0003_facts.sql`** — the time-series + context tables
```sql
-- core monthly fact table
create table metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references aois(id) on delete cascade,
  metric_key text not null references metric_catalog(metric_key),
  period_month date not null,                -- first day of month
  mean numeric, min numeric, max numeric, stddev numeric,
  pixel_count int, observed_image_count int,
  quality numeric,                           -- 0..1 clear-data confidence
  created_at timestamptz default now(),
  unique (aoi_id, metric_key, period_month)
);
create index idx_snap_lookup on metric_snapshots(aoi_id, metric_key, period_month desc);

-- one rendered map image per month → powers the time slider
create table map_frames (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references aois(id) on delete cascade,
  metric_key text not null references metric_catalog(metric_key),
  period_month date not null,
  storage_path text not null,                -- map-frames/{slug}/{metric}/{YYYY-MM}.png
  public_url text not null,
  bounds jsonb not null,                     -- [[south,west],[north,east]] for Leaflet
  width_px int, height_px int,
  legend jsonb,                              -- {min,max,unit,palette}
  created_at timestamptz default now(),
  unique (aoi_id, metric_key, period_month)
);
create index idx_frames_lookup on map_frames(aoi_id, metric_key, period_month);

create table biomass_estimates (
  aoi_id uuid primary key references aois(id) on delete cascade,
  computed_at timestamptz default now(),
  area_hectares numeric,
  agb_mg_per_ha numeric, total_agb_mg numeric,
  carbon_mg numeric, co2e_tonnes numeric,
  source text, method_note text
);

create table land_cover (
  aoi_id uuid primary key references aois(id) on delete cascade,
  computed_at timestamptz default now(),
  dominant_label text,
  classes jsonb                              -- [{code,label,percent,color}]
);

create table forest_loss (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references aois(id) on delete cascade,
  year int not null, area_hectares numeric, buffer_km int default 5,
  unique (aoi_id, year)
);
```

**`0004_jobs.sql`** — processing queue + log
```sql
create table processing_jobs (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references aois(id) on delete cascade,
  job_type text not null check (job_type in
    ('metrics','map_frames','context','full')),
  metric_key text,                           -- null = all metrics
  period_from date, period_to date,          -- bounded window keeps each run short
  status text not null default 'queued'
    check (status in ('queued','running','done','error')),
  attempts int not null default 0,
  error text, params jsonb,
  queued_at timestamptz default now(),
  started_at timestamptz, finished_at timestamptz
);
create index idx_jobs_queue on processing_jobs(status, queued_at);
```

**`0005_summary.sql`** — fast Overview rollup, refreshed by the pipeline
```sql
create materialized view aoi_summary as
select
  a.id as aoi_id, a.slug, a.name, a.chapter_id,
  g.mean        as latest_greenness,
  g.period_month as latest_month,
  b.co2e_tonnes,
  lc.dominant_label,
  (select sum(area_hectares) from forest_loss f where f.aoi_id = a.id) as forest_loss_ha
from aois a
left join lateral (
  select mean, period_month from metric_snapshots s
  where s.aoi_id = a.id and s.metric_key = 'greenness'
  order by period_month desc limit 1) g on true
left join biomass_estimates b on b.aoi_id = a.id
left join land_cover lc on lc.aoi_id = a.id;
```

**`0006_rls.sql`** — public read, service-role write
- `aois`, `metric_snapshots`, `map_frames`, `biomass_estimates`, `land_cover`,
  `forest_loss`, `chapters`, `metric_catalog`: `SELECT` allowed to `anon`
  (`aois` gated on `is_public`); all writes restricted to `service_role`.
- `processing_jobs`: `service_role` only.
- Edge Functions use the **service-role key** (in secrets) so they bypass RLS for writes;
  the dashboard uses the **anon key** for reads only.

**`0007_seed.sql`** — seed `chapters` (3), `aois` (the 6 sites, geometry =
`ST_Buffer(center::geography, buffer_meters)::geometry`), and `metric_catalog` (the full
table above with friendly names, palettes, value ranges).

### Seed AOIs — the 6 POP sites

| slug | name | chapter | lat | lon | buffer (m) | planted |
|---|---|---|---|---|---|---|
| `mataka` | Mataka | MW | -15.0456801 | 35.5141909 | 500 | 2023-08 |
| `masinde` | Masinde | MW | -15.0463662 | 35.5177218 | 500 | 2023-09 |
| `limera` | Limera | MW | -15.0736882 | 35.4631627 | 500 | 2023-08 |
| `wataka` | Wataka Primary School | MW | -15.0749518 | 35.4970456 | 500 | 2022-09 |
| `sanje` | Sanje | ZM | -15.0602778 | 27.1133333 | 500 | 2023-09 |
| `welcome-jheel` | Welcome Jheel Park, Delhi | IN | 28.6738745 | 77.2781766 | 400 | 2023-10 |

---

## Storage buckets

| Bucket | Access | Holds |
|---|---|---|
| `map-frames` | public read | One PNG per area/metric/month — the time-slider images |
| `aoi-thumbnails` | public read | A static preview image per area |
| `reports` | private (signed URLs) | Generated PDF exports (phase 2) |

`map-frames` is CDN-backed and public, so the slider loads images instantly and they never
expire — unlike Earth Engine tile URLs, which are ephemeral.

---

## Edge Functions (Deno)

Folder `POP_Agro_Forestry/supabase/functions/`. Earth Engine via
`import ee from 'npm:@google/earthengine@1.6.13'` (same as the sentinel project).

**Shared** (`_shared/`)
- `cors.ts`, `response.ts` — copied from `sentinel-agro-insight-1/supabase/functions/_shared/`.
- `earth-engine.ts` — service-account auth from secrets, `evaluate()`, `getThumbURL()` helpers.
  Adapted from the earlier Earth Engine helper pattern.
- `gee-metrics.ts` — the per-metric algorithms for metric compute, context compute,
  map-frame rendering, biomass estimates, and matched controls.
- `predictions.ts` — Supabase-native kNDVI forecast, rolling backtest, monitoring, and
  response shaping logic.
- `metric-catalog.ts` — metric definitions mirroring the `metric_catalog` table.
- `db.ts` — supabase-js client with the service-role key.

**Functions**
| Function | Trigger | Does |
|---|---|---|
| `register-aoi` | POST from dashboard | Insert a drawn polygon into `aois`, enqueue a `full` backfill |
| `run-jobs` | `pg_cron` every minute | Pull a bounded batch of `queued` jobs, run them, write rows / upload frames, mark done |
| `compute-metrics` | called by `run-jobs` | For an AOI + month window, compute numeric metrics → `metric_snapshots` |
| `render-map-frames` | called by `run-jobs` | Render monthly PNGs via `ee.Image.getThumbURL`, upload to `map-frames`, write `map_frames` |
| `compute-context` | called by `run-jobs` | Biomass + land-cover + forest-loss (slow-changing) |
| `enqueue-monthly` | `pg_cron` monthly | Find AOIs missing the newest month, insert jobs |
| `refresh-summary` | after jobs / daily | `refresh materialized view aoi_summary` |
| `health` | manual / monitoring | Earth Engine ping + DB ping |
| `overview` | dashboard overview | Serve one cached frontend-shaped rollup from `aoi_summary` + greenness facts |
| `field-logs` | captain workspace / stakeholder dashboard | Create and read field-reported visit logs and optional photo evidence for public AOIs |

**Why jobs are chunked:** Edge Functions have a wall-clock limit. Each `processing_job`
covers **one AOI + one job type + a bounded month window**. Numeric backfill jobs are
chunked to three-month windows; map-frame backfill jobs are chunked to three-month windows
and one map metric at a time so PNG rendering stays inside Edge runtime limits. `run-jobs`
processes a small bounded batch per invocation; the production worker currently caps each
call at two jobs and `pg_cron` fires it every minute with a matching `pg_net` timeout until
the queue drains. Backfill of all 6 sites spreads over a few hours instead of timing out.
The monthly maintenance job only enqueues the greenness map layer currently consumed by the
frontend; full historical multi-layer map backfill continues in the background for the
time-slider follow-up. Custom AOI registration enqueues the full planned backfill
(numeric metrics plus all four map layers), so user-drawn polygons get chart data quickly
and historical frames keep filling behind the scenes.

---

## Scheduled processing pipeline

```
enqueue-monthly (1st of month, 03:00)
        │  inserts current-month jobs for missing greenness rows/frames
        ▼
processing_jobs  ──── pg_cron every minute ───▶ run-jobs
        │                                          │ claims a time-boxed batch
        │                                          │ runs compute-* for it
        │                                          │ writes snapshots / frames
        │                                          ▼
        └──────────────── status: done ──────▶ refresh-summary
                                                   │
                                          rows are available to endpoints
                                          and future Realtime subscribers
```

`pg_cron` calls Edge Functions through `pg_net` (`net.http_post`) with the service-role key:
```sql
select cron.schedule('run-jobs','* * * * *', $$
  select net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/run-jobs?maxJobs=2&maxSeconds=34',
    headers := jsonb_build_object('Authorization','Bearer <service-role-key>'),
    body := jsonb_build_object('maxJobs', 2, 'maxSeconds', 34),
    timeout_milliseconds := 45000)
$$);
select cron.schedule('enqueue-monthly','0 3 1 * *', $$
  select net.http_post(url := 'https://<ref>.supabase.co/functions/v1/enqueue-monthly',
    headers := jsonb_build_object('Authorization','Bearer <service-role-key>')) $$);
```

**Initial/custom backfill:** seeded sites and dashboard-drawn custom polygons enqueue
`context`, three-month numeric `metrics`, and three-month `map_frames` jobs. Endpoints serve
rows as soon as each job finishes; months that are not rendered yet return `null`/no frame
instead of failing.

---

## Maps & the time slider — how it works

The headline feature: a map you scrub month-by-month to watch a site change.

**Build (backend).** For each AOI and each map layer (`has_map = true`: greenness, canopy
density, leaf vigour, radar structure), `render-map-frames`:
1. Builds that month's cloud-masked composite in Earth Engine.
2. Colours it with the metric's palette + fixed value range (from `metric_catalog`, so every
   month uses the *same* colour scale and frames are comparable).
3. Calls `ee.Image.getThumbURL({ region: aoi-bbox, dimensions: 512, format: 'png' })`,
   fetches the PNG bytes.
4. Uploads to `map-frames/{slug}/{metric}/{YYYY-MM}.png`.
5. Inserts a `map_frames` row with the geographic `bounds` and the `legend`.

**Serve (frontend, follow-up).** A Leaflet `ImageOverlay` placed at the frame's `bounds`.
A slider lists the available months (`select period_month from map_frames where aoi=…
and metric=… order by period_month`). Dragging the slider swaps the overlay's image to that
month's `public_url`; a "play" button auto-advances; adjacent frames are preloaded for
smooth scrubbing. A synced chart cursor reads `metric_snapshots` for the same month so the
number and the picture move together. A `planting_date` marker shows on the slider track.

**Why pre-rendered PNGs in Storage** (not live Earth Engine tiles): EE `getMapId` tile URLs
expire within hours and re-rendering burns quota on every view. Static PNGs on Supabase's
CDN are permanent, instant, and free to serve.

Volume: 6 sites × 4 map layers × ~65 months ≈ **1,560 frames**, ~50–150 KB each ≈
**100–250 MB** of Storage. Trivial.

---

## Realtime & Auth

- **Realtime:** Supabase publications include `metric_snapshots`, `map_frames`, and
  `processing_jobs`, but the React UI does not yet subscribe directly. Current screens read
  through the frontend-shaped Edge Function endpoints. Realtime wiring belongs with the
  time-slider/direct-table-read frontend follow-up.
- **Auth:** v1 has no user auth layer. The anon key serves public reads, and custom drawn
  areas are registered as public AOIs. (Auth-gated private areas — future.)

---

## Supabase MCP runbook

Run once the Supabase MCP is connected. Tool names vary slightly by MCP version; each step
also lists the underlying SQL/action so it works regardless.

1. **Create project** — `create_project` → name `pop-agro-forestry`. Capture project ref,
   URL, anon key, service-role key.
2. **Enable extensions** — `apply_migration 0001_extensions` (`postgis`, `pg_cron`, `pg_net`).
3. **Schema** — `apply_migration` for `0002_core` → `0006_rls` in order.
4. **Seed** — `apply_migration 0007_seed` (chapters, 6 site AOIs, full metric catalog).
5. **Storage** — create buckets `map-frames` (public), `aoi-thumbnails` (public),
   `reports` (private).
6. **Secrets** — set Edge Function secrets: `GOOGLE_PROJECT_ID`, `GOOGLE_CLIENT_EMAIL`,
   `GOOGLE_PRIVATE_KEY` (or `GOOGLE_CREDENTIALS_JSON`) — the wrkFarm GEE service account.
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are auto-injected.
7. **Deploy functions** — `deploy_edge_function` for `_shared`, `health`, `register-aoi`,
   `run-jobs`, `compute-metrics`, `render-map-frames`, `compute-context`, `enqueue-monthly`,
   `refresh-summary`.
8. **Schedule** — `execute_sql` the two `cron.schedule(...)` statements.
9. **Backfill** — `execute_sql` to insert `processing_jobs` for all 6 AOIs, 2020-01 →
   present. Numeric and map-frame work is chunked into three-month windows; map frames are
   also split by map metric. The every-minute `run-jobs` cron drains them without blocking
   public endpoints.
10. **Wire frontend env** — `get_anon_key` + project URL → `VITE_SUPABASE_URL` /
    `VITE_SUPABASE_ANON_KEY` in `POP_Agro_Forestry/.env`.
11. **Verify** — `get_logs` for function errors; SQL row-count checks (below).

> **Current workspace:** the Supabase MCP is connected to the `POP` project. Continue using
> MCP SQL/advisor/log checks for verification, and do not expose the service-role key in
> local frontend env files.

---

## First-run cost & limits

- **Compute:** ~6 sites × (numeric metric groups + 4 map layers) × 65+ months, plus any
  custom AOIs. Chunked into small bounded jobs and drained in small cron batches. Within
  Earth Engine free quota when spread out.
- **Storage:** ~100–250 MB of map PNGs.
- **Edge invocations:** a few hundred for backfill, then ~10–40/month steady state.
- **Per-job wall time:** kept small with three-month windows, one map metric per frame job,
  `maxJobs=2`, and `maxSeconds=34`.

---

## Runtime migration

- The Earth Engine logic now lives in Supabase shared function modules, chiefly
  `_shared/gee-metrics.ts` and `_shared/read-api.ts`.
- AOI resolution reads `aois.geometry` from Postgres through `aoi_api`.
- Supabase Functions are the only backend used by `src/services/api.ts`. Missing
  `VITE_SUPABASE_URL` or frontend key config is treated as a runtime configuration error.
- Drawn polygons are registered once through `register-aoi`, cached locally by generated
  slug, then read through the same cached endpoints as seeded sites.
- The overview KPI strip uses the Supabase `overview` Function rather than browser fan-out.
- **Frontend follow-up (separate task):** direct `supabase.from('metric_snapshots')` /
  `map_frames` reads and the new time-slider map component.

## Predictive MRV MVP

- `prediction_runs`, `prediction_series`, `prediction_backtests`, and
  `prediction_monitoring` store AOI-scoped kNDVI forecasts, validation metrics, uncertainty
  intervals, and unavailable reasons.
- `processing_jobs.job_type = 'predictions'` computes seasonal-naive and trend-adjusted
  forecasts directly inside the shared worker path. It does not call another Edge Function.
- Forecasts are promoted only when the trend-adjusted model beats seasonal naive in
  rolling-origin backtests. Otherwise rows are marked `unpromoted` and the frontend shows
  the reason rather than turning the output into an operational risk claim.

---

## Verification

Current verification passed:

- `npm run verify:live-api` — passed all frontend-contract checks for `health`, `overview`,
  all six seeded site endpoints, all supported air-quality gases, and invalid
  `register-aoi` handling.
- `node scripts/smoke-supabase-endpoints.mjs` — passed 71 checks, including dereferencing
  map image URLs.
- `npm run type-check` — passed.
- `npm run build` — passed.
- `deno check --config supabase/functions/deno.json $(find supabase/functions -maxdepth 2 -name index.ts | sort)` — passed.
- Supabase security advisors — clean.

Current live row/queue snapshot:

- `metric_snapshots`: `6,965` total, including `5,970` seeded-site rows.
- `map_frames`: `120` total, including `104` seeded-site rows.
- `processing_jobs`: `253 done`, `670 queued`, `0 error`, `0 stale running`.

Final backfill acceptance checks:

- `select count(*) from processing_jobs where status='error';` → `0`.
- `select count(*) from processing_jobs where status in ('queued','running');` → `0`.
- `select count(*) from map_frames;` reaches the expected historical frame count for all
  seeded sites/custom AOIs that remain in scope.
- Slider data: `select period_month, public_url from map_frames where aoi_id=(mataka)
  and metric_key='greenness' order by period_month;` returns historical rows whose URLs open
  PNGs.

---

## Out of scope (this plan)

- Frontend rewiring + the slider UI component (separate follow-up task).
- PDF report export (`reports` bucket + `export-report` function stubbed only).
- Tree-count / canopy-height detection (`tree_count` metric reserved, not built).
- Auth-gated private custom areas (all custom AOIs are public in v1).
- PM2.5/PM10 ingestion if the CAMS grid is too coarse for a site — flagged, may drop to
  context-only.

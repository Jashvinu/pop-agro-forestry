create table public.metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  metric_key text not null references public.metric_catalog(metric_key),
  period_month date not null,
  mean numeric,
  min numeric,
  max numeric,
  stddev numeric,
  pixel_count int,
  observed_image_count int,
  quality numeric check (quality is null or (quality >= 0 and quality <= 1)),
  created_at timestamptz not null default now(),
  unique (aoi_id, metric_key, period_month)
);

create index idx_snap_lookup on public.metric_snapshots (aoi_id, metric_key, period_month desc);
create index idx_snap_metric_month on public.metric_snapshots (metric_key, period_month desc);

create table public.map_frames (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  metric_key text not null references public.metric_catalog(metric_key),
  period_month date not null,
  storage_path text not null,
  public_url text not null,
  bounds jsonb not null,
  width_px int,
  height_px int,
  legend jsonb,
  created_at timestamptz not null default now(),
  unique (aoi_id, metric_key, period_month)
);

create index idx_frames_lookup on public.map_frames (aoi_id, metric_key, period_month);

create table public.biomass_estimates (
  aoi_id uuid primary key references public.aois(id) on delete cascade,
  computed_at timestamptz not null default now(),
  area_hectares numeric,
  agb_mg_per_ha numeric,
  total_agb_mg numeric,
  carbon_mg numeric,
  co2e_tonnes numeric,
  source text,
  method_note text
);

create table public.land_cover (
  aoi_id uuid primary key references public.aois(id) on delete cascade,
  computed_at timestamptz not null default now(),
  dominant_label text,
  classes jsonb
);

create table public.forest_loss (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  year int not null,
  area_hectares numeric,
  buffer_km int not null default 5,
  unique (aoi_id, year)
);

create index idx_forest_loss_aoi_year on public.forest_loss (aoi_id, year);

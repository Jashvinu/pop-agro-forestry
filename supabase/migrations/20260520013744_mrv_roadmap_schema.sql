alter table public.metric_snapshots
  add column if not exists expected_observation_count int,
  add column if not exists temporal_completeness numeric check (temporal_completeness is null or (temporal_completeness >= 0 and temporal_completeness <= 1)),
  add column if not exists spatial_coverage numeric check (spatial_coverage is null or (spatial_coverage >= 0 and spatial_coverage <= 1)),
  add column if not exists sensor_agreement numeric check (sensor_agreement is null or (sensor_agreement >= 0 and sensor_agreement <= 1)),
  add column if not exists counterfactual_stability numeric check (counterfactual_stability is null or (counterfactual_stability >= 0 and counterfactual_stability <= 1)),
  add column if not exists quality_components jsonb not null default '{}'::jsonb;

alter table public.biomass_estimates
  add column if not exists agb_se_mg_per_ha numeric,
  add column if not exists agb_lo95_mg_per_ha numeric,
  add column if not exists agb_hi95_mg_per_ha numeric,
  add column if not exists belowground_biomass_mg numeric,
  add column if not exists total_biomass_mg numeric,
  add column if not exists root_shoot_ratio numeric,
  add column if not exists carbon_fraction numeric,
  add column if not exists co2e_lo95 numeric,
  add column if not exists co2e_hi95 numeric,
  add column if not exists confidence numeric check (confidence is null or (confidence >= 0 and confidence <= 1)),
  add column if not exists ipcc_tier text check (ipcc_tier is null or ipcc_tier in ('tier_1', 'tier_2', 'tier_3')),
  add column if not exists uncertainty_note text;

alter table public.land_cover
  add column if not exists baseline_kndvi_2020 numeric,
  add column if not exists harmonic_baseline jsonb;

create table if not exists public.stocking_index_snapshots (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  period_month date not null,
  si_metric_key text not null references public.metric_catalog(metric_key),
  si_value numeric,
  si_se numeric,
  controls_n int,
  controls_si_mean numeric,
  controls_si_sd numeric,
  performance_benchmark numeric,
  project_minus_control numeric,
  donor_area jsonb,
  matching_method jsonb,
  created_at timestamptz not null default now(),
  unique (aoi_id, period_month, si_metric_key)
);

create index if not exists idx_stocking_index_lookup
  on public.stocking_index_snapshots (aoi_id, si_metric_key, period_month desc);

create table if not exists public.gedi_l4b_footprint (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  cell_id text not null,
  observation_date_range daterange,
  agbd numeric,
  agbd_se numeric,
  n_shots int,
  grid_cell jsonb,
  created_at timestamptz not null default now(),
  unique (aoi_id, cell_id)
);

create index if not exists idx_gedi_l4b_lookup
  on public.gedi_l4b_footprint (aoi_id);

create table if not exists public.chm_snapshots (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  period_date date not null,
  source text not null check (source in ('Meta_WRI_2024', 'Lang_2023', 'Potapov_2021', 'NICFI_PlanetScope', 'field_drone')),
  mean_height_m numeric,
  p90_height_m numeric,
  area_above_3m_ha numeric,
  height_se_m numeric,
  coverage_fraction numeric check (coverage_fraction is null or (coverage_fraction >= 0 and coverage_fraction <= 1)),
  created_at timestamptz not null default now(),
  unique (aoi_id, period_date, source)
);

create index if not exists idx_chm_snapshots_lookup
  on public.chm_snapshots (aoi_id, source, period_date desc);

create table if not exists public.radar_indices (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  period_month date not null,
  sigma_vv_db numeric,
  sigma_vh_db numeric,
  rvi numeric,
  dprvi numeric,
  cross_ratio numeric,
  palsar2_hh_db numeric,
  palsar2_hv_db numeric,
  palsar2_year int,
  observations_n int,
  quality numeric check (quality is null or (quality >= 0 and quality <= 1)),
  created_at timestamptz not null default now(),
  unique (aoi_id, period_month)
);

create index if not exists idx_radar_indices_lookup
  on public.radar_indices (aoi_id, period_month desc);

create table if not exists public.attribution (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  period_month date not null,
  project_anomaly numeric,
  control_anomaly numeric,
  climate_share numeric,
  project_share numeric,
  p_value numeric,
  controls_n int,
  method jsonb,
  created_at timestamptz not null default now(),
  unique (aoi_id, period_month)
);

create index if not exists idx_attribution_lookup
  on public.attribution (aoi_id, period_month desc);

create table if not exists public.uncertainty (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  period_month date not null,
  agb_mean numeric,
  agb_lo95 numeric,
  agb_hi95 numeric,
  co2e_mean numeric,
  co2e_lo95 numeric,
  co2e_hi95 numeric,
  n_mc_samples int,
  components jsonb,
  created_at timestamptz not null default now(),
  unique (aoi_id, period_month)
);

create index if not exists idx_uncertainty_lookup
  on public.uncertainty (aoi_id, period_month desc);

insert into public.metric_catalog (
  metric_key,
  display_name,
  plain_description,
  category,
  unit,
  good_direction,
  has_map,
  cadence,
  value_min,
  value_max,
  palette
)
values
  ('greenness', 'Kernel greenness', 'kNDVI headline vegetation signal; more saturation-resistant than raw NDVI.', 'health', 'index', 'up', true, 'monthly', 0, 1, '["#8c510a", "#f6e8c3", "#5ab4ac", "#01665e"]'::jsonb),
  ('ndvi_reference', 'Raw NDVI reference', 'Traditional NDVI retained for auditability and continuity.', 'health', 'index', 'up', false, 'monthly', -1, 1, null),
  ('soil_adjusted_greenness', 'Soil-adjusted greenness', 'MSAVI2 for sparse young plantings over exposed soil.', 'health', 'index', 'up', false, 'monthly', -1, 1, null),
  ('burn_severity', 'Burn severity', 'NBR vegetation burn and canopy-water stress proxy.', 'health', 'index', 'up', false, 'monthly', -1, 1, null),
  ('radar_rvi', 'Radar vegetation index', 'Sentinel-1 dual-pol RVI from linear VV/VH power.', 'structure', 'index', 'up', false, 'monthly', 0, 4, null),
  ('radar_dprvi', 'Dual-pol radar vegetation index', 'DpRVI-style Sentinel-1 structural proxy from dual-pol power balance.', 'structure', 'index', 'up', false, 'monthly', 0, 1, null),
  ('radar_cross_ratio', 'Radar cross-ratio', 'Sentinel-1 VH/VV ratio in linear power units.', 'structure', 'ratio', 'up', false, 'monthly', 0, null, null),
  ('palsar2_hv', 'ALOS PALSAR-2 HV', 'Annual L-band HV backscatter for woody biomass in miombo density ranges.', 'structure', 'dB', 'up', false, 'annual', -30, 0, null),
  ('chm_mean', 'Canopy height', 'Static canopy-height baseline from global CHM products.', 'structure', 'm', 'up', false, 'static', 0, null, null),
  ('stocking_index', 'Performance benchmark index', 'Project stocking index minus matched-control benchmark.', 'carbon', 'index', 'up', false, 'monthly', null, null, null),
  ('co2e_uncertainty', 'CO2e uncertainty interval', 'Monte Carlo propagated carbon interval.', 'carbon', 'tCO2e', 'neutral', false, 'monthly', null, null, null)
on conflict (metric_key) do update set
  display_name = excluded.display_name,
  plain_description = excluded.plain_description,
  category = excluded.category,
  unit = excluded.unit,
  good_direction = excluded.good_direction,
  has_map = excluded.has_map,
  cadence = excluded.cadence,
  value_min = excluded.value_min,
  value_max = excluded.value_max,
  palette = excluded.palette;

alter table public.stocking_index_snapshots enable row level security;
alter table public.gedi_l4b_footprint enable row level security;
alter table public.chm_snapshots enable row level security;
alter table public.radar_indices enable row level security;
alter table public.attribution enable row level security;
alter table public.uncertainty enable row level security;

grant select on table public.stocking_index_snapshots to anon, authenticated;
grant select on table public.gedi_l4b_footprint to anon, authenticated;
grant select on table public.chm_snapshots to anon, authenticated;
grant select on table public.radar_indices to anon, authenticated;
grant select on table public.attribution to anon, authenticated;
grant select on table public.uncertainty to anon, authenticated;

grant all on table public.stocking_index_snapshots to service_role;
grant all on table public.gedi_l4b_footprint to service_role;
grant all on table public.chm_snapshots to service_role;
grant all on table public.radar_indices to service_role;
grant all on table public.attribution to service_role;
grant all on table public.uncertainty to service_role;

create policy "Stocking index snapshots are readable"
  on public.stocking_index_snapshots
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = stocking_index_snapshots.aoi_id
        and a.is_public
    )
  );

create policy "GEDI L4B footprints are readable"
  on public.gedi_l4b_footprint
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = gedi_l4b_footprint.aoi_id
        and a.is_public
    )
  );

create policy "CHM snapshots are readable"
  on public.chm_snapshots
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = chm_snapshots.aoi_id
        and a.is_public
    )
  );

create policy "Radar indices are readable"
  on public.radar_indices
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = radar_indices.aoi_id
        and a.is_public
    )
  );

create policy "Attribution rows are readable"
  on public.attribution
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = attribution.aoi_id
        and a.is_public
    )
  );

create policy "Uncertainty rows are readable"
  on public.uncertainty
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = uncertainty.aoi_id
        and a.is_public
    )
  );

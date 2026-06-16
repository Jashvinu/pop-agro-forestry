create table if not exists public.ai_model_runs (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid references public.aois(id) on delete cascade,
  provider text not null check (provider in ('gemini', 'hugging_face', 'earth_engine', 'vertex_ai', 'local')),
  model_name text not null,
  task text not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'failed', 'skipped')),
  input_summary jsonb not null default '{}'::jsonb,
  output jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_model_runs_aoi_task
  on public.ai_model_runs (aoi_id, task, created_at desc);

create table if not exists public.ai_site_reports (
  aoi_id uuid primary key references public.aois(id) on delete cascade,
  generated_at timestamptz not null default now(),
  provider text not null default 'local',
  model_name text not null default 'deterministic-summary',
  status text not null default 'draft' check (status in ('draft', 'generated', 'fallback', 'failed')),
  summary text not null,
  confidence_level text check (confidence_level in ('low', 'medium', 'high')),
  confidence_score numeric check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 1)),
  key_findings jsonb not null default '[]'::jsonb,
  caveats jsonb not null default '[]'::jsonb,
  recommended_actions jsonb not null default '[]'::jsonb,
  report_json jsonb not null default '{}'::jsonb,
  source_snapshot jsonb not null default '{}'::jsonb
);

create table if not exists public.aoi_covariates (
  aoi_id uuid primary key references public.aois(id) on delete cascade,
  computed_at timestamptz not null default now(),
  dynamic_world jsonb not null default '{}'::jsonb,
  terrain jsonb not null default '{}'::jsonb,
  hls jsonb not null default '{}'::jsonb,
  landsat jsonb not null default '{}'::jsonb,
  matching_features jsonb not null default '{}'::jsonb,
  data_gaps jsonb not null default '[]'::jsonb
);

create table if not exists public.matched_control_candidates (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  candidate_key text not null,
  generated_at timestamptz not null default now(),
  centroid jsonb not null,
  candidate_geometry jsonb,
  distance_km numeric,
  match_score numeric,
  selected boolean not null default false,
  covariates jsonb not null default '{}'::jsonb,
  unique (aoi_id, candidate_key)
);

create index if not exists idx_matched_controls_aoi_score
  on public.matched_control_candidates (aoi_id, match_score);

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
  ('dynamic_tree_probability', 'Dynamic World tree probability', 'Near-real-time tree-cover probability from Dynamic World.', 'land', 'probability', 'up', false, 'monthly', 0, 1, null),
  ('dynamic_crop_probability', 'Dynamic World crop probability', 'Near-real-time crop probability for agriculture-vs-tree attribution checks.', 'land', 'probability', 'neutral', false, 'monthly', 0, 1, null),
  ('dynamic_bare_probability', 'Dynamic World bare probability', 'Near-real-time bare-ground probability for young-planting and disturbance checks.', 'land', 'probability', 'down', false, 'monthly', 0, 1, null),
  ('dynamic_built_probability', 'Dynamic World built probability', 'Near-real-time built-up probability for urban and encroachment context.', 'land', 'probability', 'down', false, 'monthly', 0, 1, null),
  ('hls_kndvi', 'HLS kNDVI', 'Harmonized Landsat-Sentinel kNDVI for optical gap-filling.', 'health', 'index', 'up', false, 'monthly', 0, 1, null),
  ('hls_ndmi', 'HLS NDMI', 'Harmonized Landsat-Sentinel vegetation moisture index.', 'health', 'index', 'up', false, 'monthly', -1, 1, null),
  ('hls_nbr', 'HLS NBR', 'Harmonized Landsat-Sentinel burn severity and canopy-water proxy.', 'health', 'index', 'up', false, 'monthly', -1, 1, null),
  ('hls_clear_observations', 'HLS clear observations', 'Cloud-screened HLS observations available in the month.', 'health', 'count', 'up', false, 'monthly', 0, null, null),
  ('landsat_surface_temp', 'Landsat surface temperature', 'Landsat 8/9 Level-2 land surface temperature for urban heat context.', 'climate', 'C', 'neutral', false, 'monthly', null, null, null),
  ('ai_confidence', 'AI confidence score', 'Composite confidence score from coverage, agreement, controls, and uncertainty.', 'carbon', 'score', 'up', false, 'monthly', 0, 1, null)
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

alter table public.ai_model_runs enable row level security;
alter table public.ai_site_reports enable row level security;
alter table public.aoi_covariates enable row level security;
alter table public.matched_control_candidates enable row level security;

grant select on table public.ai_model_runs to anon, authenticated;
grant select on table public.ai_site_reports to anon, authenticated;
grant select on table public.aoi_covariates to anon, authenticated;
grant select on table public.matched_control_candidates to anon, authenticated;

grant all on table public.ai_model_runs to service_role;
grant all on table public.ai_site_reports to service_role;
grant all on table public.aoi_covariates to service_role;
grant all on table public.matched_control_candidates to service_role;

create policy "AI model runs are readable"
  on public.ai_model_runs
  for select
  to anon, authenticated
  using (
    aoi_id is null or exists (
      select 1 from public.aois a
      where a.id = ai_model_runs.aoi_id
        and a.is_public
    )
  );

create policy "AI site reports are readable"
  on public.ai_site_reports
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = ai_site_reports.aoi_id
        and a.is_public
    )
  );

create policy "AOI covariates are readable"
  on public.aoi_covariates
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = aoi_covariates.aoi_id
        and a.is_public
    )
  );

create policy "Matched control candidates are readable"
  on public.matched_control_candidates
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = matched_control_candidates.aoi_id
        and a.is_public
    )
  );

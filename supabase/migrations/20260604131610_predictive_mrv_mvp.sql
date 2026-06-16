alter table public.processing_jobs
  drop constraint if exists processing_jobs_job_type_check;

alter table public.processing_jobs
  add constraint processing_jobs_job_type_check
  check (job_type in ('metrics', 'map_frames', 'context', 'full', 'predictions'));

alter table public.ai_site_reports
  drop constraint if exists ai_site_reports_status_check;

update public.ai_site_reports
set
  status = 'rules_based',
  provider = case when provider = 'local' then 'rules_based' else provider end,
  model_name = case when model_name = 'deterministic-summary' then 'rules-based-summary' else model_name end
where status = 'fallback'
   or provider = 'local'
   or model_name = 'deterministic-summary';

alter table public.ai_site_reports
  alter column model_name set default 'rules-based-summary',
  alter column status set default 'draft',
  add constraint ai_site_reports_status_check
  check (status in ('draft', 'generated', 'rules_based', 'failed'));

create table if not exists public.prediction_runs (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  target_metric_key text not null references public.metric_catalog(metric_key),
  model_version text not null,
  selected_model text not null check (selected_model in ('seasonal_naive', 'trend_adjusted', 'unavailable')),
  status text not null check (status in ('succeeded', 'unpromoted', 'unavailable', 'failed')),
  generated_month date not null,
  input_start date,
  input_end date,
  horizon_months int[] not null default array[1,3],
  input_points int not null default 0,
  latest_input_month date,
  unavailable_reasons jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (aoi_id, target_metric_key, generated_month, model_version)
);

create index if not exists idx_prediction_runs_lookup
  on public.prediction_runs (aoi_id, target_metric_key, generated_month desc, generated_at desc);

create table if not exists public.prediction_series (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.prediction_runs(id) on delete cascade,
  aoi_id uuid not null references public.aois(id) on delete cascade,
  target_metric_key text not null references public.metric_catalog(metric_key),
  forecast_month date not null,
  horizon_months int not null,
  model_name text not null check (model_name in ('seasonal_naive', 'trend_adjusted')),
  observed_value numeric,
  expected_value numeric,
  forecast_value numeric,
  lower95 numeric,
  upper95 numeric,
  anomaly_value numeric,
  promoted boolean not null default false,
  risk_label text not null check (risk_label in ('low', 'moderate', 'high', 'unavailable')),
  risk_reason text,
  created_at timestamptz not null default now(),
  unique (run_id, forecast_month, horizon_months)
);

create index if not exists idx_prediction_series_lookup
  on public.prediction_series (aoi_id, target_metric_key, forecast_month);

create table if not exists public.prediction_backtests (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.prediction_runs(id) on delete cascade,
  aoi_id uuid not null references public.aois(id) on delete cascade,
  target_metric_key text not null references public.metric_catalog(metric_key),
  model_name text not null check (model_name in ('seasonal_naive', 'trend_adjusted')),
  horizon_months int not null,
  folds int not null default 0,
  mae numeric,
  rmse numeric,
  interval_coverage numeric check (interval_coverage is null or (interval_coverage >= 0 and interval_coverage <= 1)),
  baseline_mae numeric,
  promoted boolean not null default false,
  metrics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (run_id, model_name, horizon_months)
);

create index if not exists idx_prediction_backtests_lookup
  on public.prediction_backtests (aoi_id, target_metric_key, horizon_months);

create table if not exists public.prediction_monitoring (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.prediction_runs(id) on delete cascade,
  aoi_id uuid not null references public.aois(id) on delete cascade,
  target_metric_key text not null references public.metric_catalog(metric_key),
  latest_input_month date,
  freshness_days int,
  input_points int not null default 0,
  missing_months int not null default 0,
  drift_score numeric check (drift_score is null or (drift_score >= 0 and drift_score <= 1)),
  quality_score numeric check (quality_score is null or (quality_score >= 0 and quality_score <= 1)),
  unavailable_reasons jsonb not null default '[]'::jsonb,
  checked_at timestamptz not null default now(),
  unique (run_id)
);

create index if not exists idx_prediction_monitoring_lookup
  on public.prediction_monitoring (aoi_id, target_metric_key, checked_at desc);

alter table public.prediction_runs enable row level security;
alter table public.prediction_series enable row level security;
alter table public.prediction_backtests enable row level security;
alter table public.prediction_monitoring enable row level security;

revoke all on table public.prediction_runs from anon, authenticated;
revoke all on table public.prediction_series from anon, authenticated;
revoke all on table public.prediction_backtests from anon, authenticated;
revoke all on table public.prediction_monitoring from anon, authenticated;

grant select on table public.prediction_runs to anon, authenticated;
grant select on table public.prediction_series to anon, authenticated;
grant select on table public.prediction_backtests to anon, authenticated;
grant select on table public.prediction_monitoring to anon, authenticated;

grant all on table public.prediction_runs to service_role;
grant all on table public.prediction_series to service_role;
grant all on table public.prediction_backtests to service_role;
grant all on table public.prediction_monitoring to service_role;

drop policy if exists "Prediction runs are readable" on public.prediction_runs;
drop policy if exists "Prediction series are readable" on public.prediction_series;
drop policy if exists "Prediction backtests are readable" on public.prediction_backtests;
drop policy if exists "Prediction monitoring is readable" on public.prediction_monitoring;

create policy "Prediction runs are readable"
  on public.prediction_runs
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = prediction_runs.aoi_id
        and a.is_public
    )
  );

create policy "Prediction series are readable"
  on public.prediction_series
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = prediction_series.aoi_id
        and a.is_public
    )
  );

create policy "Prediction backtests are readable"
  on public.prediction_backtests
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = prediction_backtests.aoi_id
        and a.is_public
    )
  );

create policy "Prediction monitoring is readable"
  on public.prediction_monitoring
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.aois a
      where a.id = prediction_monitoring.aoi_id
        and a.is_public
    )
  );

create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  job_type text not null check (job_type in ('metrics', 'map_frames', 'context', 'full')),
  metric_key text references public.metric_catalog(metric_key),
  period_from date,
  period_to date,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  attempts int not null default 0,
  error text,
  params jsonb,
  queued_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create index idx_jobs_queue on public.processing_jobs (status, queued_at);
create index idx_jobs_aoi_status on public.processing_jobs (aoi_id, status);

create or replace function public.claim_next_processing_job()
returns table (
  id uuid,
  aoi_id uuid,
  job_type text,
  metric_key text,
  period_from date,
  period_to date,
  attempts int,
  params jsonb,
  aoi_slug text,
  aoi_name text,
  geometry jsonb,
  bounds jsonb,
  buffer_meters int
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  claimed public.processing_jobs;
begin
  update public.processing_jobs j
  set
    status = 'running',
    attempts = j.attempts + 1,
    started_at = now(),
    finished_at = null,
    error = null
  where j.id = (
    select q.id
    from public.processing_jobs q
    where q.status = 'queued'
    order by q.queued_at, q.id
    limit 1
    for update skip locked
  )
  returning j.* into claimed;

  if claimed.id is null then
    return;
  end if;

  return query
  select
    claimed.id,
    claimed.aoi_id,
    claimed.job_type,
    claimed.metric_key,
    claimed.period_from,
    claimed.period_to,
    claimed.attempts,
    claimed.params,
    a.slug,
    a.name,
    st_asgeojson(a.geometry)::jsonb,
    jsonb_build_array(
      jsonb_build_array(st_ymin(st_envelope(a.geometry)), st_xmin(st_envelope(a.geometry))),
      jsonb_build_array(st_ymax(st_envelope(a.geometry)), st_xmax(st_envelope(a.geometry)))
    ),
    a.buffer_meters
  from public.aois a
  where a.id = claimed.aoi_id;
end;
$$;

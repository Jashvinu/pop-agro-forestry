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
    status = case when j.attempts >= 3 then 'error' else 'queued' end,
    error = case
      when j.attempts >= 3 then 'stale running job exceeded 5 minutes and reached max attempts'
      else null
    end,
    started_at = case when j.attempts >= 3 then j.started_at else null end,
    finished_at = case when j.attempts >= 3 then now() else null end
  where j.status = 'running'
    and j.started_at < now() - interval '5 minutes';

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
    order by
      case q.job_type
        when 'context' then 0
        when 'metrics' then 1
        when 'map_frames' then 2
        else 3
      end,
      coalesce(q.period_to, '9999-12-31'::date) desc,
      coalesce(q.period_from, '9999-12-31'::date) desc,
      q.queued_at,
      q.id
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

revoke execute on function public.claim_next_processing_job() from anon, authenticated, public;
grant execute on function public.claim_next_processing_job() to service_role;

create or replace function public.refresh_aoi_summary()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  is_populated boolean;
begin
  select c.relispopulated
  into is_populated
  from pg_class c
  where c.oid = 'public.aoi_summary'::regclass;

  if is_populated then
    refresh materialized view concurrently public.aoi_summary;
  else
    refresh materialized view public.aoi_summary;
  end if;
end;
$$;

revoke execute on function public.refresh_aoi_summary() from anon, authenticated, public;
grant execute on function public.refresh_aoi_summary() to service_role;

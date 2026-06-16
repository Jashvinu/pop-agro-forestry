create or replace function public.refresh_aoi_summary()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    refresh materialized view concurrently public.aoi_summary;
  exception
    when object_not_in_prerequisite_state then
      refresh materialized view public.aoi_summary;
  end;
end;
$$;

revoke execute on function public.refresh_aoi_summary() from anon, authenticated, public;
grant execute on function public.refresh_aoi_summary() to service_role;

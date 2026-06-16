create materialized view public.aoi_summary as
select
  a.id as aoi_id,
  a.slug,
  a.name,
  a.chapter_id,
  g.mean as latest_greenness,
  g.period_month as latest_month,
  b.co2e_tonnes,
  lc.dominant_label,
  (
    select sum(f.area_hectares)
    from public.forest_loss f
    where f.aoi_id = a.id
  ) as forest_loss_ha
from public.aois a
left join lateral (
  select s.mean, s.period_month
  from public.metric_snapshots s
  where s.aoi_id = a.id
    and s.metric_key = 'greenness'
  order by s.period_month desc
  limit 1
) g on true
left join public.biomass_estimates b on b.aoi_id = a.id
left join public.land_cover lc on lc.aoi_id = a.id
where a.is_public
with no data;

create unique index idx_aoi_summary_aoi_id on public.aoi_summary (aoi_id);
create index idx_aoi_summary_slug on public.aoi_summary (slug);

create or replace function public.refresh_aoi_summary()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  refresh materialized view concurrently public.aoi_summary;
end;
$$;

revoke all on table public.aoi_summary from anon, authenticated, public;
grant select on table public.aoi_summary to anon, authenticated;
grant all on table public.aoi_summary to service_role;

revoke execute on function public.refresh_aoi_summary() from anon, authenticated, public;
grant execute on function public.refresh_aoi_summary() to service_role;

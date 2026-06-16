alter table public.chapters enable row level security;
alter table public.aois enable row level security;
alter table public.metric_catalog enable row level security;
alter table public.metric_snapshots enable row level security;
alter table public.map_frames enable row level security;
alter table public.biomass_estimates enable row level security;
alter table public.land_cover enable row level security;
alter table public.forest_loss enable row level security;
alter table public.processing_jobs enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

grant usage on schema public to anon, authenticated, service_role;

grant select on table public.chapters to anon, authenticated;
grant select on table public.aois to anon, authenticated;
grant select on table public.metric_catalog to anon, authenticated;
grant select on table public.metric_snapshots to anon, authenticated;
grant select on table public.map_frames to anon, authenticated;
grant select on table public.biomass_estimates to anon, authenticated;
grant select on table public.land_cover to anon, authenticated;
grant select on table public.forest_loss to anon, authenticated;
grant select on table public.aoi_api to anon, authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.create_custom_aoi(text, text, jsonb, int, date, text) to service_role;
grant execute on function public.claim_next_processing_job() to service_role;

create policy "Public chapters are readable"
  on public.chapters
  for select
  to anon, authenticated
  using (true);

create policy "Public AOIs are readable"
  on public.aois
  for select
  to anon, authenticated
  using (is_public);

create policy "Metric catalog is readable"
  on public.metric_catalog
  for select
  to anon, authenticated
  using (true);

create policy "Metric snapshots are readable"
  on public.metric_snapshots
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = metric_snapshots.aoi_id
        and a.is_public
    )
  );

create policy "Map frames are readable"
  on public.map_frames
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = map_frames.aoi_id
        and a.is_public
    )
  );

create policy "Biomass estimates are readable"
  on public.biomass_estimates
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = biomass_estimates.aoi_id
        and a.is_public
    )
  );

create policy "Land cover is readable"
  on public.land_cover
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = land_cover.aoi_id
        and a.is_public
    )
  );

create policy "Forest loss is readable"
  on public.forest_loss
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = forest_loss.aoi_id
        and a.is_public
    )
  );

create policy "Public map frame objects are readable"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id in ('map-frames', 'aoi-thumbnails'));

alter publication supabase_realtime add table public.metric_snapshots;
alter publication supabase_realtime add table public.map_frames;
alter publication supabase_realtime add table public.processing_jobs;

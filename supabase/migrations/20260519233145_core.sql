create table public.chapters (
  id text primary key,
  name text not null,
  tree_target int,
  trees_reported int,
  activities int,
  summary text
);

create table public.aois (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  kind text not null check (kind in ('site', 'custom')),
  chapter_id text references public.chapters(id),
  geometry geometry(Polygon, 4326) not null,
  center geometry(Point, 4326),
  buffer_meters int,
  planting_date date,
  narrative text,
  is_public boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_aois_geometry on public.aois using gist (geometry);
create index idx_aois_chapter on public.aois (chapter_id);

create table public.metric_catalog (
  metric_key text primary key,
  display_name text not null,
  plain_description text not null,
  category text not null check (category in ('health', 'structure', 'carbon', 'air', 'climate', 'land')),
  unit text,
  good_direction text check (good_direction in ('up', 'down', 'neutral')),
  has_map boolean not null default false,
  cadence text not null default 'monthly' check (cadence in ('monthly', 'seasonal', 'annual', 'static')),
  value_min numeric,
  value_max numeric,
  palette jsonb
);

create or replace view public.aoi_api
with (security_invoker = true)
as
select
  a.id,
  a.slug,
  a.name,
  a.kind,
  a.chapter_id,
  a.buffer_meters,
  a.planting_date,
  a.narrative,
  a.is_public,
  st_asgeojson(a.geometry)::jsonb as geometry,
  st_asgeojson(a.center)::jsonb as center,
  st_area(a.geometry::geography) / 10000.0 as area_hectares,
  a.created_at,
  a.updated_at
from public.aois a
where a.is_public;

create or replace function public.create_custom_aoi(
  p_slug text,
  p_name text,
  p_geometry jsonb,
  p_buffer_meters int default null,
  p_planting_date date default null,
  p_narrative text default null
)
returns public.aois
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  geom geometry(Polygon, 4326);
  inserted public.aois;
begin
  if p_geometry is null then
    raise exception 'geometry is required';
  end if;

  geom := st_setsrid(st_geomfromgeojson(p_geometry::text), 4326)::geometry(Polygon, 4326);

  insert into public.aois (
    slug,
    name,
    kind,
    geometry,
    center,
    buffer_meters,
    planting_date,
    narrative,
    is_public
  )
  values (
    p_slug,
    p_name,
    'custom',
    geom,
    st_centroid(geom)::geometry(Point, 4326),
    p_buffer_meters,
    p_planting_date,
    p_narrative,
    true
  )
  returning * into inserted;

  return inserted;
end;
$$;

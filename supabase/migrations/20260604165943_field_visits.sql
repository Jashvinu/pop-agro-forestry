create table if not exists public.field_visits (
  id uuid primary key default gen_random_uuid(),
  aoi_id uuid not null references public.aois(id) on delete cascade,
  captain_name text not null check (char_length(trim(captain_name)) between 1 and 120),
  visit_date date not null,
  activity_type text not null check (
    activity_type in (
      'planting',
      'nursery',
      'maintenance',
      'monitoring',
      'training',
      'risk_check',
      'other'
    )
  ),
  tree_count int check (tree_count is null or tree_count >= 0),
  sapling_count int check (sapling_count is null or sapling_count >= 0),
  survival_observed_count int check (survival_observed_count is null or survival_observed_count >= 0),
  maintenance_status text not null default 'not_checked' check (
    maintenance_status in (
      'not_checked',
      'healthy',
      'needs_water',
      'weeding_needed',
      'pest_or_damage',
      'follow_up_needed'
    )
  ),
  risk_flags text[] not null default array[]::text[],
  notes text check (notes is null or char_length(notes) <= 3000),
  photos jsonb not null default '[]'::jsonb,
  evidence_status text not null default 'field_reported' check (
    evidence_status in ('field_reported', 'needs_review', 'published')
  ),
  source text not null default 'captain_demo' check (source in ('captain_demo', 'captain_workspace')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_field_visits_aoi_date
  on public.field_visits (aoi_id, visit_date desc, created_at desc);

create index if not exists idx_field_visits_created_at
  on public.field_visits (created_at desc);

alter table public.field_visits enable row level security;

revoke all on table public.field_visits from anon, authenticated;
grant select on table public.field_visits to anon, authenticated;
grant all on table public.field_visits to service_role;

drop policy if exists "Field visits are readable for public AOIs" on public.field_visits;

create policy "Field visits are readable for public AOIs"
  on public.field_visits
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.aois a
      where a.id = field_visits.aoi_id
        and a.is_public
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'field-photos',
    'field-photos',
    true,
    10485760,
    array['image/png', 'image/jpeg', 'image/webp']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types,
  updated_at = now();

drop policy if exists "Public field photo objects are readable" on storage.objects;

create policy "Public field photo objects are readable"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'field-photos');

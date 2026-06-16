alter table public.land_cover
  add column if not exists baseline_ndvi_2020 numeric;

insert into public.chapters (id, name, tree_target, trees_reported, activities, summary)
values
  ('MW', 'Malawi', 9500, 0, 11, 'Community-Led Afforestation and Reforestation Project, Machinga District. Most agroforestry-focused chapter; nurseries integrated with farmer training and food crops.'),
  ('ZM', 'Zambia', 1500, 120, 22, 'Lusaka Province initiative with schools and Ranchdale agroecology demo. Public map currently has one Sanje pin in central Zambia.'),
  ('IN', 'India', 5000, 4000, 9, 'Delhi NCR urban tree plantation, framed around biodiversity loss and PM2.5/PM10 air pollution.')
on conflict (id) do update set
  name = excluded.name,
  tree_target = excluded.tree_target,
  trees_reported = excluded.trees_reported,
  activities = excluded.activities,
  summary = excluded.summary;

insert into public.aois (slug, name, kind, chapter_id, geometry, center, buffer_meters, planting_date, narrative, is_public)
values
  (
    'mataka',
    'Mataka',
    'site',
    'MW',
    st_buffer(st_setsrid(st_point(35.5141909, -15.0456801), 4326)::geography, 500)::geometry(Polygon, 4326),
    st_setsrid(st_point(35.5141909, -15.0456801), 4326),
    500,
    '2023-08-15',
    'Tree nursery establishment in Mataka village with farmer training in nursery establishment, soil mixing, and pot filling.',
    true
  ),
  (
    'masinde',
    'Masinde',
    'site',
    'MW',
    st_buffer(st_setsrid(st_point(35.5177218, -15.0463662), 4326)::geography, 500)::geometry(Polygon, 4326),
    st_setsrid(st_point(35.5177218, -15.0463662), 4326),
    500,
    '2023-09-01',
    'Community-led afforestation plot adjacent to Mataka.',
    true
  ),
  (
    'limera',
    'Limera',
    'site',
    'MW',
    st_buffer(st_setsrid(st_point(35.4631627, -15.0736882), 4326)::geography, 500)::geometry(Polygon, 4326),
    st_setsrid(st_point(35.4631627, -15.0736882), 4326),
    500,
    '2023-08-20',
    'Afforestation plot integrated with ecological agriculture and mango grafting trainings.',
    true
  ),
  (
    'wataka',
    'Wataka Primary School',
    'site',
    'MW',
    st_buffer(st_setsrid(st_point(35.4970456, -15.0749518), 4326)::geography, 500)::geometry(Polygon, 4326),
    st_setsrid(st_point(35.4970456, -15.0749518), 4326),
    500,
    '2022-09-15',
    'Primary school site with water harvesting and school-led tree planting.',
    true
  ),
  (
    'sanje',
    'Sanje',
    'site',
    'ZM',
    st_buffer(st_setsrid(st_point(27.1133333, -15.0602778), 4326)::geography, 500)::geometry(Polygon, 4326),
    st_setsrid(st_point(27.1133333, -15.0602778), 4326),
    500,
    '2023-09-01',
    'Planting site pinned in central Zambia by POP public map; this differs from Lusaka activity narratives.',
    true
  ),
  (
    'welcome-jheel',
    'Welcome Jheel Park, Delhi',
    'site',
    'IN',
    st_buffer(st_setsrid(st_point(77.2781766, 28.6738745), 4326)::geography, 400)::geometry(Polygon, 4326),
    st_setsrid(st_point(77.2781766, 28.6738745), 4326),
    400,
    '2023-10-01',
    'Urban afforestation in northeast Delhi, the single mapped site for the Delhi NCR target.',
    true
  )
on conflict (slug) do update set
  name = excluded.name,
  chapter_id = excluded.chapter_id,
  geometry = excluded.geometry,
  center = excluded.center,
  buffer_meters = excluded.buffer_meters,
  planting_date = excluded.planting_date,
  narrative = excluded.narrative,
  is_public = excluded.is_public,
  updated_at = now();

insert into public.metric_catalog (
  metric_key,
  display_name,
  plain_description,
  category,
  unit,
  good_direction,
  has_map,
  cadence,
  value_min,
  value_max,
  palette
)
values
  ('greenness', 'Greenness', 'Overall plant health and leaf cover.', 'health', 'index', 'up', true, 'monthly', 0, 1, '["#8c510a", "#f6e8c3", "#5ab4ac", "#01665e"]'::jsonb),
  ('canopy_density', 'Canopy density', 'How thick or full the canopy is.', 'health', 'index', 'up', true, 'monthly', 0, 1, '["#ffffcc", "#a1dab4", "#41b6c4", "#225ea8"]'::jsonb),
  ('leaf_vigour', 'Leaf vigour', 'Chlorophyll strength and early stress warning.', 'health', 'index', 'up', true, 'monthly', 0, 0.8, '["#fff7bc", "#fec44f", "#31a354", "#006837"]'::jsonb),
  ('plant_moisture', 'Plant moisture', 'Water held in the vegetation.', 'health', 'index', 'up', false, 'monthly', -0.5, 0.8, '["#8c510a", "#dfc27d", "#80cdc1", "#01665e"]'::jsonb),
  ('radar_structure', 'Canopy structure (radar)', 'Physical bulk of vegetation that can be measured through cloud.', 'structure', 'dB', 'up', true, 'monthly', -30, 0, '["#f7fbff", "#6baed6", "#2171b5", "#08306b"]'::jsonb),
  ('radar_surface', 'Surface roughness (radar)', 'Ground and canopy roughness that can be measured through cloud.', 'structure', 'dB', 'neutral', false, 'monthly', -25, 5, '["#f7fcf0", "#addd8e", "#31a354", "#00441b"]'::jsonb),
  ('biomass', 'Stored wood', 'Above-ground woody mass per hectare.', 'carbon', 'Mg/ha', 'up', false, 'static', 0, 250, null),
  ('carbon_co2e', 'Carbon locked away', 'CO2-equivalent held in above-ground woody biomass.', 'carbon', 'tCO2e', 'up', false, 'static', 0, null, null),
  ('pollution_no2', 'Traffic and combustion pollution', 'Nitrogen-dioxide in the air.', 'air', 'mol/m2', 'down', false, 'monthly', 0, 0.0003, null),
  ('pollution_co', 'Carbon-monoxide pollution', 'Carbon monoxide from burning and engines.', 'air', 'mol/m2', 'down', false, 'monthly', 0, 0.08, null),
  ('haze_aerosol', 'Smoke and dust haze', 'Airborne soot and dust haze.', 'air', 'index', 'down', false, 'monthly', -2, 5, null),
  ('pm25', 'Fine-dust pollution', 'Small particulate matter PM2.5.', 'air', 'ug/m3', 'down', false, 'monthly', 0, null, null),
  ('pm10', 'Coarse-dust pollution', 'Small particulate matter PM10.', 'air', 'ug/m3', 'down', false, 'monthly', 0, null, null),
  ('rainfall', 'Rainfall', 'Monthly rain total.', 'climate', 'mm/month', 'neutral', false, 'monthly', 0, null, null),
  ('ground_heat', 'Ground heat', 'Land-surface temperature.', 'climate', 'C', 'neutral', false, 'monthly', null, null, null),
  ('air_temp', 'Air temperature', 'Two-meter air temperature.', 'climate', 'C', 'neutral', false, 'monthly', null, null, null),
  ('soil_moisture', 'Soil moisture', 'Water in the topsoil.', 'climate', 'm3/m3', 'neutral', false, 'monthly', 0, 1, null),
  ('fire_activity', 'Fire activity', 'Fire detections in or near the area.', 'climate', 'detections', 'down', false, 'annual', 0, null, null),
  ('land_cover', 'Land-cover mix', 'What the land is: trees, crops, built-up, water, bare ground, and more.', 'land', '%', 'neutral', false, 'static', 0, 100, null),
  ('forest_loss', 'Nearby forest loss', 'Tree-cover loss in the surrounding 5 km.', 'land', 'ha', 'down', false, 'annual', 0, null, null),
  ('tree_count', 'Tree count and canopy cover', 'Estimated trees and canopy cover, reserved for phase 2.', 'land', 'count', 'up', false, 'static', 0, null, null)
on conflict (metric_key) do update set
  display_name = excluded.display_name,
  plain_description = excluded.plain_description,
  category = excluded.category,
  unit = excluded.unit,
  good_direction = excluded.good_direction,
  has_map = excluded.has_map,
  cadence = excluded.cadence,
  value_min = excluded.value_min,
  value_max = excluded.value_max,
  palette = excluded.palette;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('map-frames', 'map-frames', true, 10485760, array['image/png']),
  ('aoi-thumbnails', 'aoi-thumbnails', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('reports', 'reports', false, 52428800, array['application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types,
  updated_at = now();

select cron.schedule('pop-run-jobs', '* * * * *', $$
  select net.http_post(
    url := 'https://nbbtixgngglvgwwqrrin.supabase.co/functions/v1/run-jobs',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'pop_service_role_key' limit 1), '')
    ),
    body := '{}'::jsonb
  );
$$);

select cron.schedule('pop-enqueue-monthly', '0 3 1 * *', $$
  select net.http_post(
    url := 'https://nbbtixgngglvgwwqrrin.supabase.co/functions/v1/enqueue-monthly',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'pop_service_role_key' limit 1), '')
    ),
    body := '{}'::jsonb
  );
$$);

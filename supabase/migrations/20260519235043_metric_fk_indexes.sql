create index if not exists idx_map_frames_metric_key
  on public.map_frames (metric_key);

create index if not exists idx_processing_jobs_metric_key
  on public.processing_jobs (metric_key);

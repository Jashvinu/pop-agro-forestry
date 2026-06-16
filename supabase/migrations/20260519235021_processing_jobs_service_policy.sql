create policy "Service role manages processing jobs"
  on public.processing_jobs
  for all
  to service_role
  using (true)
  with check (true);

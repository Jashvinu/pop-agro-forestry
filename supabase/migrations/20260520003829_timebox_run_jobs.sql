select cron.unschedule(jobid)
from cron.job
where jobname = 'pop-run-jobs';

select cron.schedule('pop-run-jobs', '* * * * *', $$
  select net.http_post(
    url := 'https://nbbtixgngglvgwwqrrin.supabase.co/functions/v1/run-jobs?maxJobs=2&maxSeconds=34',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'pop_service_role_key' limit 1), '')
    ),
    body := jsonb_build_object('maxJobs', 2, 'maxSeconds', 34),
    timeout_milliseconds := 45000
  );
$$);

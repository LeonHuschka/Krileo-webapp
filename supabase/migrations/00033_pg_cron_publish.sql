-- Every 5 minutes Supabase calls the web app's /api/cron/content-publish:
-- auto-posting, uploads nobody marked as done, and starting waiting cuts.
-- The call carries a secret that is generated here and never leaves the
-- database: the web app asks check_cron_secret() whether it matches.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'pgcron_secret', 'pg_cron -> web app cron routes')
where not exists (select 1 from vault.secrets where name = 'pgcron_secret');

create or replace function public.check_cron_secret(s text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'pgcron_secret' and decrypted_secret = s);
$$;

revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;

select cron.schedule(
  'content-publish',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://krileo-webapp.vercel.app/api/cron/content-publish',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'pgcron_secret')
    ),
    timeout_milliseconds := 290000
  );
  $$
);

-- =========================================================
-- Ediz Barber : envoi automatique des rappels
-- À lancer APRÈS la mise en ligne du site sur Vercel.
-- 1. Remplace TON-SITE par l'adresse Vercel (ex : ediz-barber.vercel.app)
-- 2. Remplace TON_CRON_SECRET par la valeur de CRON_SECRET mise dans Vercel
-- 3. Colle dans Supabase > SQL Editor > Run
-- Toutes les 10 minutes, Supabase appelle le site, qui envoie les rappels dus.
-- =========================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'rappels-ediz-barber',
  '*/10 * * * *',
  $$
  select net.http_get(
    url := 'https://TON-SITE/api/cron/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer TON_CRON_SECRET'),
    timeout_milliseconds := 30000
  );
  $$
);

-- Pour vérifier que ça tourne :
--   select * from cron.job_run_details order by start_time desc limit 10;
-- Pour arrêter :
--   select cron.unschedule('rappels-ediz-barber');

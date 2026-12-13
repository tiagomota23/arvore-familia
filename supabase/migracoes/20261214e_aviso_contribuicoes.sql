-- 14/12 (Tiago): email ao gestor por cada contribuição (agrupadas por pessoa: envia ao fim de 10 min sem novas, no máximo 30 min),
-- nunca as do gestor. O pg_cron chama a função notify (tipo contrib_lote) de 5 em 5 min, só quando há contribuições por avisar.
-- A chave usada é a anon (pública, a mesma de config.js); a função faz o resto com a chave de serviço e respeita o intervalo.
begin;
alter table public.contribuicoes add column if not exists notificado_em timestamptz;
update public.contribuicoes set notificado_em = now() where notificado_em is null;   -- as que já existem não geram email
create extension if not exists pg_net;
create extension if not exists pg_cron;
commit;
select cron.unschedule('notify-contribuicoes') where exists (select 1 from cron.job where jobname = 'notify-contribuicoes');
select cron.schedule('notify-contribuicoes', '*/5 * * * *', $c$
  select net.http_post(
    url := 'https://khuybebmdnzttexjdngf.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtodXliZWJtZG56dHRleGpkbmdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NTkwNzUsImV4cCI6MjExMDQzNTA3NX0.VxFIkIGAD2U_23-RsnQ0G6V3vJ6-TGGPep0Bnf5sEjU', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtodXliZWJtZG56dHRleGpkbmdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NTkwNzUsImV4cCI6MjExMDQzNTA3NX0.VxFIkIGAD2U_23-RsnQ0G6V3vJ6-TGGPep0Bnf5sEjU'),
    body := '{"type":"contrib_lote"}'::jsonb)
  where exists (select 1 from public.contribuicoes where notificado_em is null)
$c$);
select jobname, schedule, active from cron.job;

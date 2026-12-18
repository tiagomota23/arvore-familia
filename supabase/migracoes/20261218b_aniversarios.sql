-- Árvore da Família — migração 18/12/2026: avisos de ANIVERSÁRIO (pedido do Tiago).
--   * arvore_rel ganha nasc_dia, nasc_mes, nasc_ano (ano só se a data de nascimento for exata). Escritos pelo exportador
--     (tools/exportar.py, relacoes()); arvore_rel continua só para a chave de serviço (sem grants a anon/authenticated).
--   * aniversarios_hoje(): pessoas VIVAS com dia e mês conhecidos que fazem anos hoje (hora de Lisboa); 29/2 → 28/2 nos anos comuns.
--   * push_membros(): subscrições de quem lê a árvore (mesma regra de tem_arvore(): membro com pessoa escolhida, ou gestor).
--     Hoje todos os membros leem a mesma camada «familia» (sem filtro por família), logo veem todos os vivos.
--   * push_envios: marca o dia já enviado (um envio por dia, por mais que a função seja chamada).
--   * cron «push-aniversarios» às 08:00 e 09:00 UTC; a função só envia quando são 09h em Lisboa (inverno UTC+0, verão UTC+1).
-- Cópia de segurança: colunas e tabelas novas; não mexe em dados existentes.
-- Reverter:
--   select cron.unschedule('push-aniversarios');
--   drop function if exists public.aniversarios_hoje(); drop function if exists public.push_membros(); drop table if exists public.push_envios;
--   alter table public.arvore_rel drop column if exists nasc_dia, drop column if exists nasc_mes, drop column if exists nasc_ano;
-- Idempotente.

begin;
alter table public.arvore_rel add column if not exists nasc_dia smallint check (nasc_dia between 1 and 31);
alter table public.arvore_rel add column if not exists nasc_mes smallint check (nasc_mes between 1 and 12);
alter table public.arvore_rel add column if not exists nasc_ano smallint;

create table if not exists public.push_envios (
  dia  date not null,
  tipo text not null,
  em   timestamptz not null default now(),
  n    int,
  primary key (dia, tipo)
);
alter table public.push_envios enable row level security;
revoke all on public.push_envios from public, anon, authenticated;
grant all on public.push_envios to service_role;

create or replace function public.aniversarios_hoje() returns table (pessoa_id text, nome text, anos int)
language sql stable security definer set search_path = public as $$
  with h as (select (now() at time zone 'Europe/Lisbon')::date as d)
  select r.pessoa_id, r.nome,
         case when r.nasc_ano is not null then extract(year from h.d)::int - r.nasc_ano end
    from public.arvore_rel r, h
   where r.vivo and r.nasc_dia is not null and r.nasc_mes is not null
     and (   (r.nasc_mes = extract(month from h.d) and r.nasc_dia = extract(day from h.d))
          or (r.nasc_mes = 2 and r.nasc_dia = 29 and extract(month from h.d) = 2 and extract(day from h.d) = 28
              and not ((extract(year from h.d)::int % 4 = 0 and extract(year from h.d)::int % 100 <> 0) or extract(year from h.d)::int % 400 = 0)))
   order by r.nome
$$;
revoke execute on function public.aniversarios_hoje() from public, anon, authenticated;
grant execute on function public.aniversarios_hoje() to service_role;

create or replace function public.push_membros() returns setof public.push_subscricoes
language sql stable security definer set search_path = public as $$
  select s.* from public.push_subscricoes s
    join auth.users u on u.id = s.user_id
    join public.membros m on m.email = lower(u.email) and (m.pessoa_id is not null or m.papel = 'gestor')
$$;
revoke execute on function public.push_membros() from public, anon, authenticated;
grant execute on function public.push_membros() to service_role;
commit;

select cron.unschedule('push-aniversarios') where exists (select 1 from cron.job where jobname = 'push-aniversarios');
select cron.schedule('push-aniversarios', '0 8,9 * * *', $c$
  select net.http_post(
    url := 'https://khuybebmdnzttexjdngf.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtodXliZWJtZG56dHRleGpkbmdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NTkwNzUsImV4cCI6MjExMDQzNTA3NX0.VxFIkIGAD2U_23-RsnQ0G6V3vJ6-TGGPep0Bnf5sEjU', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtodXliZWJtZG56dHRleGpkbmdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NTkwNzUsImV4cCI6MjExMDQzNTA3NX0.VxFIkIGAD2U_23-RsnQ0G6V3vJ6-TGGPep0Bnf5sEjU'),
    body := '{"type":"aniversarios"}'::jsonb)
$c$);
select jobname, schedule, active from cron.job;

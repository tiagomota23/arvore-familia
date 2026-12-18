-- Árvore da Família — migração 18/12/2026: avisos Web Push (app instalada) ao gestor, ao lado do email.
--   * push_subscricoes: uma linha por dispositivo/browser que ativou «Ativar avisos». Cada utilizador só vê, cria e apaga as suas.
--   * push_gestores(): as subscrições dos gestores (membros.papel = 'gestor', pelo email da conta), só para a chave de serviço
--     (função push); a função apaga as subscrições mortas (404/410) e marca ultimo_ok.
-- Cópia de segurança: tabela nova, não mexe em nada que exista (nada a copiar para bk).
-- Reverter (desfaz tudo o que esta migração cria):
--   drop function if exists public.push_gestores();
--   drop table if exists public.push_subscricoes;
-- Idempotente: pode correr-se de novo.

begin;

create table if not exists public.push_subscricoes (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint  text not null unique,
  p256dh    text not null,
  auth      text not null,
  criado_em timestamptz not null default now(),
  ultimo_ok timestamptz,                         -- último envio aceite pelo serviço de push
  ua        text                                 -- navigator.userAgent (para o gestor saber que dispositivo é)
);
create index if not exists push_subscricoes_user on public.push_subscricoes (user_id);
alter table public.push_subscricoes enable row level security;

drop policy if exists push_sel on public.push_subscricoes;
drop policy if exists push_ins on public.push_subscricoes;
drop policy if exists push_upd on public.push_subscricoes;
drop policy if exists push_del on public.push_subscricoes;
create policy push_sel on public.push_subscricoes for select to authenticated using (user_id = (select auth.uid()));
create policy push_ins on public.push_subscricoes for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_membro()));
-- update só para o upsert do próprio (mesmo endpoint renovado no mesmo dispositivo)
create policy push_upd on public.push_subscricoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_del on public.push_subscricoes for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_subscricoes from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscricoes to authenticated;
grant all on public.push_subscricoes to service_role;

-- destinatários: subscrições cujo dono (auth.users.email) é gestor em membros
create or replace function public.push_gestores() returns setof public.push_subscricoes
language sql stable security definer set search_path = public as $$
  select s.* from public.push_subscricoes s
    join auth.users u on u.id = s.user_id
    join public.membros m on m.email = lower(u.email) and m.papel = 'gestor'
$$;
revoke execute on function public.push_gestores() from public, anon, authenticated;
grant execute on function public.push_gestores() to service_role;

commit;
select 'ok' as push;

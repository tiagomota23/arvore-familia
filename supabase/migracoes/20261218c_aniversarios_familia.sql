-- Árvore da Família — migração 18/12/2026 (c): aniversários SÓ da família próxima de cada utilizador (decisão do Tiago 18/12).
--   * familia_proxima(p_ego): parentes de p_ego, contados a partir DELE (a pessoa associada do utilizador), a partir de arvore_rel
--     (pa, cj, fl, ir, escritos pelo exportador): cônjuge(s); pais, filhos e netos; irmãos e avós; tios, sobrinhos e primos direitos.
--     Tios, sobrinhos e primos são de sangue (os cônjuges deles não entram). Exclui o próprio.
--   * push_aniversarios(): para cada subscrição de um membro COM pessoa associada, os aniversários de hoje (aniversarios_hoje())
--     que estão na família próxima dessa pessoa. Quem não tem pessoa associada não recebe nada (também o gestor).
--   * familia_proxima_contagens(): por membro com pessoa associada (sem nomes nem emails), quantas pessoas vivas com dia/mês de
--     nascimento conhecido estão na sua lista — para o teste do Tiago.
--   Tudo só para a chave de serviço; o cálculo fica no servidor, nunca no telemóvel.
-- Reverter: drop function if exists public.push_aniversarios(); drop function if exists public.familia_proxima_contagens();
--           drop function if exists public.familia_proxima(text);   (a função push volta a usar push_membros(): redeploy da versão anterior)
-- Idempotente.

begin;
create or replace function public.familia_proxima(p_ego text) returns setof text
language sql stable security definer set search_path = public as $$
  with e    as (select * from public.arvore_rel where pessoa_id = p_ego),
       pa   as (select unnest(pa) id from e),
       cj   as (select unnest(cj) id from e),
       fl   as (select unnest(fl) id from e),
       ir   as (select unnest(ir) id from e
                union select unnest(r.fl) from public.arvore_rel r where r.pessoa_id in (select id from pa)),
       netos as (select unnest(r.fl) id from public.arvore_rel r where r.pessoa_id in (select id from fl)),
       avos as (select unnest(r.pa) id from public.arvore_rel r where r.pessoa_id in (select id from pa)),
       tios as ((select unnest(r.fl) id from public.arvore_rel r where r.pessoa_id in (select id from avos)
                 union select unnest(r.ir) from public.arvore_rel r where r.pessoa_id in (select id from pa))
                except select id from pa),
       sobrinhos as (select unnest(r.fl) id from public.arvore_rel r where r.pessoa_id in (select id from ir where id <> p_ego)),
       primos as (select unnest(r.fl) id from public.arvore_rel r where r.pessoa_id in (select id from tios))
  select distinct id from (
    select id from cj union select id from pa union select id from fl union select id from netos
    union select id from ir union select id from avos union select id from tios union select id from sobrinhos union select id from primos
  ) x where id is not null and id <> p_ego
$$;
revoke execute on function public.familia_proxima(text) from public, anon, authenticated;
grant execute on function public.familia_proxima(text) to service_role;

create or replace function public.push_aniversarios()
returns table (id uuid, endpoint text, p256dh text, auth text, pessoa_id text, nome text, anos int)
language sql stable security definer set search_path = public as $$
  with a as (select * from public.aniversarios_hoje())
  select s.id, s.endpoint, s.p256dh, s.auth, a.pessoa_id, a.nome, a.anos
    from public.push_subscricoes s
    join auth.users u on u.id = s.user_id
    join public.membros m on m.email = lower(u.email) and m.pessoa_id is not null
    join a on a.pessoa_id in (select public.familia_proxima(m.pessoa_id))
   order by s.id, a.nome
$$;
revoke execute on function public.push_aniversarios() from public, anon, authenticated;
grant execute on function public.push_aniversarios() to service_role;

create or replace function public.familia_proxima_contagens()
returns table (n_membro int, papel text, com_avisos boolean, pessoas int)
language sql stable security definer set search_path = public as $$
  select (row_number() over (order by m.papel desc, m.added_at))::int, m.papel,
         exists (select 1 from public.push_subscricoes s join auth.users u on u.id = s.user_id where lower(u.email) = m.email),
         (select count(*) from public.arvore_rel r
           where r.pessoa_id in (select public.familia_proxima(m.pessoa_id)) and r.vivo and r.nasc_dia is not null and r.nasc_mes is not null)::int
    from public.membros m where m.pessoa_id is not null
$$;
revoke execute on function public.familia_proxima_contagens() from public, anon, authenticated;
grant execute on function public.familia_proxima_contagens() to service_role;
commit;

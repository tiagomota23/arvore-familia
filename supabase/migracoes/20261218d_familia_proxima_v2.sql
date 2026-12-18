-- Árvore da Família — migração 18/12/2026 (d): nova definição de «família próxima» (Tiago 18/12, no chat da sessão Páginas):
--   «todos os descendentes (e cônjuges de descendentes) do casal base da árvore + círculo de até 5 graus da própria pessoa».
--   * familia_proxima(p_ego, p_familia) = união de:
--       A) o casal base da família do membro (familias.casal_a, casal_b), todos os seus descendentes e os cônjuges desses descendentes;
--       B) os parentes de sangue de p_ego até ao 5.º grau (contagem civil: sobe até ao antepassado comum e desce; irmãos 2.º,
--          tios e sobrinhos 3.º, primos direitos 4.º, filhos de primos direitos e tios-avôs 5.º…) e o(s) cônjuge(s) de p_ego.
--     Exclui o próprio. Substitui familia_proxima(text) da migração (c).
--   * push_aniversarios() e familia_proxima_contagens() passam a usar a família do membro (membros.familia_id).
--   Tudo só para a chave de serviço.
-- Reverter: correr de novo 20261218c_aniversarios_familia.sql e drop function if exists public.familia_proxima(text, uuid);
-- Idempotente.

begin;
create or replace function public.familia_proxima(p_ego text, p_familia uuid) returns setof text
language sql stable security definer set search_path = public as $$
  with recursive
  base as (select unnest(array[f.casal_a, f.casal_b]) id from public.familias f where f.id = p_familia),
  desc_base(id) as (
    select id from base where id is not null
    union
    select unnest(r.fl) from public.arvore_rel r join desc_base d on r.pessoa_id = d.id
  ),
  conj_desc as (select unnest(r.cj) id from public.arvore_rel r where r.pessoa_id in (select id from desc_base)),
  sobe(id, u) as (
    select p_ego, 0
    union
    select unnest(r.pa), s.u + 1 from public.arvore_rel r join sobe s on r.pessoa_id = s.id where s.u < 5
  ),
  desce(id, g) as (
    select id, u from sobe
    union
    select unnest(r.fl), d.g + 1 from public.arvore_rel r join desce d on r.pessoa_id = d.id where d.g < 5
  ),
  conj_ego as (select unnest(cj) id from public.arvore_rel where pessoa_id = p_ego)
  select distinct id from (
    select id from desc_base union select id from conj_desc union select id from desce union select id from conj_ego
  ) x where id is not null and id <> p_ego
$$;
revoke execute on function public.familia_proxima(text, uuid) from public, anon, authenticated;
grant execute on function public.familia_proxima(text, uuid) to service_role;

create or replace function public.push_aniversarios()
returns table (id uuid, endpoint text, p256dh text, auth text, pessoa_id text, nome text, anos int)
language sql stable security definer set search_path = public as $$
  with a as (select * from public.aniversarios_hoje())
  select s.id, s.endpoint, s.p256dh, s.auth, a.pessoa_id, a.nome, a.anos
    from public.push_subscricoes s
    join auth.users u on u.id = s.user_id
    join public.membros m on m.email = lower(u.email) and m.pessoa_id is not null
    join a on a.pessoa_id in (select public.familia_proxima(m.pessoa_id, m.familia_id))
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
           where r.pessoa_id in (select public.familia_proxima(m.pessoa_id, m.familia_id)) and r.vivo and r.nasc_dia is not null and r.nasc_mes is not null)::int
    from public.membros m where m.pessoa_id is not null
$$;
revoke execute on function public.familia_proxima_contagens() from public, anon, authenticated;
grant execute on function public.familia_proxima_contagens() to service_role;

drop function if exists public.familia_proxima(text);
commit;

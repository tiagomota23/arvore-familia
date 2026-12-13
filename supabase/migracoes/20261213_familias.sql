-- Árvore da Família — migração 13/12/2026: famílias, Pessoa associada, casal raiz, âncora; convites por família (URL + código).
-- Ordens do Arquiteto (pedidos do Tiago, 13/12 20:45–21:50). Correr de uma vez no SQL Editor (é uma só transação).
--
-- Modelo:
--   * familias: casal raiz (casal_a = marido, ou pessoa A; casal_b), nome que dá o título, âncora por omissão (nula → casal_a),
--     e o convite da família: url_token (vários usos, até o gestor o desativar) + código guardado em hash (bcrypt).
--   * membros: pessoa_id = «Pessoa associada» (parentescos, geração, ramo, linha, «O meu perfil»); nula até a pessoa se associar.
--     associacao: 'confirmada' | 'por_confirmar' (escolhida pela própria pessoa; o gestor confirma).
--     casal_a / casal_b / familia_nome / ancora: substituições por utilizador (nulas → as da família).
--   * codigo_falhas: 5 códigos errados → bloqueio de 1 h, por email e por IP.
--   * Os convites antigos de uso único (tabela convites, criar_convite, apagar_convite) e mudar_ancora saem.
--   * Tudo o que mexe em associações passa por RPCs que confirmam is_gestor() no servidor.

begin;

-- ---------- 0. cópia de segurança (esquema bk, fora da API)
create schema if not exists bk;
revoke all on schema bk from public, anon, authenticated;
create table bk.membros_20261213 as table public.membros;
create table bk.pedidos_20261213 as table public.pedidos;
create table bk.convites_20261213 as table public.convites;

-- ---------- 1. famílias
create table if not exists public.familias (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  casal_a     text not null,                 -- marido (ou pessoa A)
  casal_b     text,
  ancora      text,                          -- nula → casal_a
  url_token   text unique,
  url_ativo   boolean not null default false,
  codigo_hash text,
  codigo_em   timestamptz,
  created_at  timestamptz not null default now(),
  created_by  text
);
alter table public.familias enable row level security;

create table if not exists public.codigo_falhas (
  chave         text primary key,              -- 'e:<email>' ou 'ip:<ip>'
  falhas        int not null default 0,
  bloqueado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.codigo_falhas enable row level security;

-- ---------- 2. membros
alter table public.membros alter column pessoa_id drop not null;
alter table public.membros add column if not exists familia_id   uuid references public.familias(id) on delete set null;
alter table public.membros add column if not exists casal_a      text;
alter table public.membros add column if not exists casal_b      text;
alter table public.membros add column if not exists familia_nome text;
alter table public.membros add column if not exists ancora       text;
alter table public.membros add column if not exists associacao   text not null default 'confirmada' check (associacao in ('confirmada', 'por_confirmar'));
alter table public.membros add column if not exists url_usado    text;

-- 1.ª família e membros atuais (confirmados)
insert into public.familias (nome, casal_a, casal_b, created_by) values ('Família de Tiago e Catarina Mota', '1000003', '1000005', 'migração 13/12');
update public.membros set familia_id = (select id from public.familias where casal_a = '1000003' and casal_b = '1000005' limit 1), associacao = 'confirmada';

-- ---------- 3. saem os convites antigos
drop function if exists public.criar_convite(text, text, text);
drop function if exists public.apagar_convite(text);
drop function if exists public.mudar_ancora(text, text);
drop function if exists public.pedir_acesso(text);
drop function if exists public.aprovar_pedido(uuid, text);
alter table public.pedidos drop constraint if exists pedidos_convite_fkey;
alter table public.pedidos drop column if exists convite;
drop table if exists public.convites;

-- ---------- 4. valores efetivos de um membro
create or replace function public.membro_json(m public.membros) returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'email', m.email, 'nome', m.nome, 'papel', m.papel, 'pessoa_id', m.pessoa_id, 'associacao', m.associacao,
    'familia_id', m.familia_id, 'familia', f.nome,
    'casal_a', coalesce(m.casal_a, f.casal_a), 'casal_b', case when m.casal_a is not null then m.casal_b else coalesce(m.casal_b, f.casal_b) end,
    'familia_nome', coalesce(m.familia_nome, f.nome),
    'ancora', coalesce(m.ancora, case when m.casal_a is null then f.ancora end, coalesce(m.casal_a, f.casal_a), m.pessoa_id),
    'ancora_omissao', m.ancora is null,
    'subst', json_build_object('casal_a', m.casal_a, 'casal_b', m.casal_b, 'familia_nome', m.familia_nome, 'ancora', m.ancora),
    'url_usado', m.url_usado, 'added_at', m.added_at, 'added_by', m.added_by)
  from (select 1) x left join public.familias f on f.id = m.familia_id
$$;
revoke execute on function public.membro_json(public.membros) from public, anon, authenticated;

create or replace function public.meu_acesso() returns json language sql stable security definer set search_path = public as
$$ select public.membro_json(m) from public.membros m where m.email = public.meu_email() $$;

-- ---------- 5. entrada pela família (URL + código), com limite de tentativas
create or replace function public.entrar_familia(p_token text, p_codigo text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := public.meu_email();
  v_nome text := nullif(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name'), '');
  v_ip text := nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_ch text[];
  v_bl timestamptz;
  v_f public.familias;
begin
  if v_email = '' then raise exception 'sem sessão'; end if;
  if public.is_membro() then return json_build_object('estado', 'membro'); end if;
  v_ch := array_remove(array['e:' || v_email, case when v_ip is not null then 'ip:' || v_ip end], null);
  select max(bloqueado_ate) into v_bl from public.codigo_falhas where chave = any(v_ch) and bloqueado_ate > now();
  if v_bl is not null then return json_build_object('estado', 'bloqueado', 'ate', v_bl); end if;
  select * into v_f from public.familias where url_token = p_token and url_ativo;
  if not found then return json_build_object('estado', 'link_invalido'); end if;
  if v_f.codigo_hash is null or coalesce(p_codigo, '') = '' or crypt(upper(regexp_replace(p_codigo, '[^A-Za-z0-9]', '', 'g')), v_f.codigo_hash) <> v_f.codigo_hash then
    insert into public.codigo_falhas as c (chave, falhas, atualizado_em) select k, 1, now() from unnest(v_ch) k
      on conflict (chave) do update set falhas = case when c.bloqueado_ate is not null and c.bloqueado_ate <= now() then 1 else c.falhas + 1 end,
                                        bloqueado_ate = case when c.bloqueado_ate is not null and c.bloqueado_ate <= now() then null else c.bloqueado_ate end,
                                        atualizado_em = now();
    update public.codigo_falhas set bloqueado_ate = now() + interval '1 hour', falhas = 0 where chave = any(v_ch) and falhas >= 5;
    select max(bloqueado_ate) into v_bl from public.codigo_falhas where chave = any(v_ch) and bloqueado_ate > now();
    if v_bl is not null then return json_build_object('estado', 'bloqueado', 'ate', v_bl); end if;
    return json_build_object('estado', 'codigo_errado', 'restam', 5 - coalesce((select max(falhas) from public.codigo_falhas where chave = any(v_ch)), 0));
  end if;
  delete from public.codigo_falhas where chave = 'e:' || v_email;
  insert into public.membros (email, nome, papel, pessoa_id, familia_id, associacao, url_usado, added_by)
    values (v_email, v_nome, 'membro', null, v_f.id, 'por_confirmar', v_f.url_token, 'convite da família')
    on conflict (email) do nothing;
  return json_build_object('estado', 'membro');
end $$;

-- pessoas já associadas a outro utilizador (só os ids; para o seletor não as mostrar)
create or replace function public.pessoas_ocupadas() returns json language sql stable security definer set search_path = public as
$$ select coalesce(json_agg(distinct pessoa_id), '[]') from public.membros where pessoa_id is not null and email <> public.meu_email() and public.is_membro() $$;

-- a própria pessoa associa-se (1.º passo obrigatório); fica por confirmar e o gestor é avisado (pedidos + notify)
create or replace function public.associar_me(p_pessoa text, p_nome text default null) returns json
language plpgsql security definer set search_path = public as $$
declare v public.membros;
begin
  select * into v from public.membros where email = public.meu_email();
  if not found then raise exception 'sem acesso'; end if;
  if v.pessoa_id is not null and v.associacao = 'confirmada' then raise exception 'a associação já foi confirmada pelo gestor'; end if;
  if coalesce(p_pessoa, '') !~ '^\d{7}$' then raise exception 'pessoa inválida'; end if;
  if exists (select 1 from public.membros where pessoa_id = p_pessoa and email <> v.email) then raise exception 'essa pessoa já está associada a outro utilizador'; end if;
  update public.membros set pessoa_id = p_pessoa, associacao = 'por_confirmar' where email = v.email;
  insert into public.pedidos (email, nome, user_id, pessoa_id, pessoa_nome, estado)
    values (v.email, v.nome, auth.uid(), p_pessoa, p_nome, 'pendente')
    on conflict (email) do update set pessoa_id = excluded.pessoa_id, pessoa_nome = excluded.pessoa_nome, estado = 'pendente', notified_at = null, decided_at = null, decided_by = null;
  return json_build_object('estado', 'por_confirmar', 'notificar', true);
end $$;

-- quem entra com Google sem ser membro e sem link da família: fica registado o pedido (sem convite)
create or replace function public.pedir_acesso() returns json
language plpgsql security definer set search_path = public as $$
declare
  v_email text := public.meu_email();
  v_nome text := nullif(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name'), '');
  v public.pedidos;
begin
  if v_email = '' then raise exception 'sem sessão'; end if;
  if public.is_membro() then return json_build_object('estado', 'membro'); end if;
  select * into v from public.pedidos where email = v_email;
  if found and v.estado = 'bloqueado' then return json_build_object('estado', 'bloqueado'); end if;
  if not found then
    insert into public.pedidos (email, nome, user_id) values (v_email, v_nome, auth.uid()) returning * into v;
  elsif v.estado <> 'pendente' then
    update public.pedidos set estado = 'pendente', notified_at = null, decided_at = null, pessoa_id = null, pessoa_nome = null where id = v.id returning * into v;
  end if;
  return json_build_object('estado', 'pendente', 'notificar', v.notified_at is null);
end $$;

-- ---------- 6. gestão (só gestor)
create or replace function public.gestao_listar() returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return json_build_object(
    'membros',  coalesce((select json_agg(public.membro_json(m) order by m.papel desc, m.nome) from public.membros m), '[]'),
    'familias', coalesce((select json_agg(json_build_object('id', f.id, 'nome', f.nome, 'casal_a', f.casal_a, 'casal_b', f.casal_b, 'ancora', f.ancora,
                  'url_token', f.url_token, 'url_ativo', f.url_ativo, 'tem_codigo', f.codigo_hash is not null, 'codigo_em', f.codigo_em,
                  'n_membros', (select count(*) from public.membros m where m.familia_id = f.id),
                  'pelo_url', coalesce((select json_agg(json_build_object('email', m.email, 'nome', m.nome, 'em', m.added_at) order by m.added_at desc) from public.membros m where m.url_usado is not null and m.url_usado = f.url_token), '[]'))
                  order by f.created_at) from public.familias f), '[]'),
    'pedidos',  coalesce((select json_agg(p order by p.created_at desc) from public.pedidos p where p.estado = 'pendente' and not exists (select 1 from public.membros m where m.email = p.email)), '[]'));
end $$;

-- altera um utilizador: só as chaves presentes em p (null limpa a substituição). Chaves: pessoa_id, familia_id, casal_a, casal_b, familia_nome, ancora, confirmar
create or replace function public.gestao_membro(p_email text, p jsonb) returns json language plpgsql security definer set search_path = public as $$
declare v public.membros;
begin
  perform public.exigir_gestor();
  select * into v from public.membros where email = lower(p_email);
  if not found then raise exception 'utilizador inexistente'; end if;
  if p ? 'pessoa_id' then
    if coalesce(p ->> 'pessoa_id', '') !~ '^\d{7}$' then raise exception 'pessoa inválida'; end if;
    v.pessoa_id := p ->> 'pessoa_id';
  end if;
  if p ? 'familia_id' then v.familia_id := nullif(p ->> 'familia_id', '')::uuid; end if;
  if p ? 'casal_a' then v.casal_a := nullif(p ->> 'casal_a', ''); end if;
  if p ? 'casal_b' then v.casal_b := nullif(p ->> 'casal_b', ''); end if;
  if p ? 'familia_nome' then v.familia_nome := nullif(trim(p ->> 'familia_nome'), ''); end if;
  if p ? 'ancora' then v.ancora := nullif(p ->> 'ancora', ''); end if;
  if coalesce((p ->> 'confirmar')::boolean, false) then
    if v.pessoa_id is null then raise exception 'falta a pessoa associada'; end if;
    v.associacao := 'confirmada';
    update public.pedidos set estado = 'aprovado', decided_at = now(), decided_by = public.meu_email() where email = v.email and estado = 'pendente';
  end if;
  update public.membros set pessoa_id = v.pessoa_id, familia_id = v.familia_id, casal_a = v.casal_a, casal_b = v.casal_b,
    familia_nome = v.familia_nome, ancora = v.ancora, associacao = v.associacao where email = v.email;
  return (select public.membro_json(m) from public.membros m where m.email = v.email);
end $$;

-- aprova um pedido de quem entrou sem link: fica membro da família escolhida, com a pessoa confirmada
create or replace function public.aprovar_pedido(p_id uuid, p_pessoa text, p_familia uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare v public.pedidos;
begin
  perform public.exigir_gestor();
  if coalesce(p_pessoa, '') !~ '^\d{7}$' then raise exception 'falta a pessoa associada'; end if;
  select * into v from public.pedidos where id = p_id and estado = 'pendente';
  if not found then raise exception 'pedido inexistente ou já decidido'; end if;
  insert into public.membros (email, nome, papel, pessoa_id, familia_id, associacao, added_by)
    values (v.email, v.nome, 'membro', p_pessoa, coalesce(p_familia, (select id from public.familias order by created_at limit 1)), 'confirmada', public.meu_email())
    on conflict (email) do update set pessoa_id = excluded.pessoa_id, familia_id = excluded.familia_id, associacao = 'confirmada';
  update public.pedidos set estado = 'aprovado', decided_at = now(), decided_by = public.meu_email() where id = p_id;
end $$;

-- cria (p_id nulo) ou altera uma família: chaves nome, casal_a, casal_b, ancora
create or replace function public.gestao_familia(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.familias;
begin
  perform public.exigir_gestor();
  if p_id is null then
    if coalesce(p ->> 'casal_a', '') = '' or coalesce(trim(p ->> 'nome'), '') = '' then raise exception 'faltam o casal ou o nome'; end if;
    insert into public.familias (nome, casal_a, casal_b, ancora, created_by)
      values (trim(p ->> 'nome'), p ->> 'casal_a', nullif(p ->> 'casal_b', ''), nullif(p ->> 'ancora', ''), public.meu_email()) returning * into v;
    return v.id;
  end if;
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  update public.familias set
    nome = case when p ? 'nome' and coalesce(trim(p ->> 'nome'), '') <> '' then trim(p ->> 'nome') else nome end,
    casal_a = case when p ? 'casal_a' and coalesce(p ->> 'casal_a', '') <> '' then p ->> 'casal_a' else casal_a end,
    casal_b = case when p ? 'casal_b' then nullif(p ->> 'casal_b', '') else casal_b end,
    ancora = case when p ? 'ancora' then nullif(p ->> 'ancora', '') else ancora end
  where id = p_id;
  return p_id;
end $$;

-- URL da família: gera um novo (o antigo deixa de servir) e ativa-o
create or replace function public.familia_url(p_id uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text := translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_');
begin
  perform public.exigir_gestor();
  update public.familias set url_token = t, url_ativo = true where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  return t;
end $$;

create or replace function public.familia_desativar(p_id uuid) returns void language plpgsql security definer set search_path = public as
$$ begin perform public.exigir_gestor(); update public.familias set url_ativo = false where id = p_id; end $$;

-- código da família: gera um novo (8 caracteres, sem 0/O/1/I), guarda só o hash e devolve-o uma vez
create or replace function public.familia_codigo(p_id uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; b bytea := gen_random_bytes(8); i int;
begin
  perform public.exigir_gestor();
  for i in 0..7 loop c := c || substr(a, 1 + (get_byte(b, i) % 32), 1); end loop;
  update public.familias set codigo_hash = crypt(c, gen_salt('bf', 10)), codigo_em = now() where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  return substr(c, 1, 4) || '-' || substr(c, 5, 4);
end $$;

-- ---------- 7. permissões das funções
do $$ declare f text; begin
  foreach f in array array['meu_acesso()', 'entrar_familia(text,text)', 'pessoas_ocupadas()', 'associar_me(text,text)', 'pedir_acesso()',
                           'gestao_listar()', 'gestao_membro(text,jsonb)', 'aprovar_pedido(uuid,text,uuid)', 'gestao_familia(uuid,jsonb)',
                           'familia_url(uuid)', 'familia_desativar(uuid)', 'familia_codigo(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on public.familias, public.codigo_falhas from anon, authenticated;
grant all on public.familias, public.codigo_falhas to service_role;

commit;
select 'ok' as familias_20261213;

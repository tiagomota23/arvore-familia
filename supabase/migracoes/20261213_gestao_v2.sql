-- Árvore da Família — migração 13/12/2026 (3): Gestão v2 (pedidos do Tiago 22:00–23:15, via Arquiteto).
--   * Família = UMA âncora (casal_a = âncora; casal_b = cônjuge escolhido, derivado da âncora). Acabam as substituições por utilizador.
--   * O link (url_token) passa a hash: depois de gerado nunca volta ao cliente nem aos registos.
--   * familia_nome_link(token): só o nome da família, para o ecrã de arranque antes do login.
--   * acessos: um acesso = abrir a app ou voltar depois de ≥ 30 min; só o gestor lê (pela gestão).
--   * arvore_rel ganha nome/busca/datas/pais/vivo; pessoas_para_associar(q): só pessoas VIVAS da árvore da família do utilizador
--     (parentes de sangue do casal raiz e cônjuges deles), sem as ocupadas — filtro no servidor.
-- Depois de entrar, a leitura continua sem filtro por família (arvore_export «familia» e imagens: is_membro()).

begin;
create table if not exists bk.membros_20261213b as table public.membros;
create table if not exists bk.familias_20261213b as table public.familias;
revoke all on all tables in schema bk from public, anon, authenticated;

-- ---------- famílias: só a âncora
update public.familias set ancora = coalesce(ancora, casal_a);
update public.familias set casal_a = ancora;
alter table public.familias alter column ancora set not null;

-- ---------- link em hash
alter table public.familias add column if not exists url_hash text unique;
alter table public.familias add column if not exists url_em timestamptz;
update public.familias set url_hash = encode(extensions.digest(url_token, 'sha256'), 'hex'), url_em = coalesce(url_em, created_at) where url_token is not null and url_hash is null;
update public.membros set url_usado = encode(extensions.digest(url_usado, 'sha256'), 'hex') where url_usado is not null and length(url_usado) <> 64;
alter table public.familias drop column if exists url_token;

-- ---------- acessos
create table if not exists public.acessos (id bigserial primary key, email text not null, em timestamptz not null default now());
create index if not exists acessos_email_em on public.acessos (email, em desc);
alter table public.acessos enable row level security;
revoke all on public.acessos from anon, authenticated;
insert into public.acessos (email, em)
  select m.email, u.last_sign_in_at from public.membros m join auth.users u on lower(u.email) = m.email
  where u.last_sign_in_at is not null and not exists (select 1 from public.acessos a where a.email = m.email);

-- ---------- arvore_rel: dados para o diálogo inicial
alter table public.arvore_rel add column if not exists nome text;
alter table public.arvore_rel add column if not exists busca text;
alter table public.arvore_rel add column if not exists datas text;
alter table public.arvore_rel add column if not exists pais text;
alter table public.arvore_rel add column if not exists vivo boolean not null default false;

-- ---------- utilizador: herda tudo da família
create or replace function public.membro_json(m public.membros) returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'email', m.email, 'nome', m.nome, 'papel', m.papel, 'pessoa_id', m.pessoa_id, 'associacao', m.associacao,
    'familia_id', m.familia_id, 'familia', f.nome, 'familia_nome', f.nome,
    'casal_a', f.casal_a, 'casal_b', f.casal_b, 'ancora', coalesce(f.ancora, m.pessoa_id),
    'added_at', m.added_at, 'added_by', m.added_by)
  from (select 1) x left join public.familias f on f.id = m.familia_id
$$;
revoke execute on function public.membro_json(public.membros) from public, anon, authenticated;
alter table public.membros drop column if exists casal_a, drop column if exists casal_b, drop column if exists familia_nome, drop column if exists ancora;

-- meu_acesso regista o acesso (no máximo um por 30 min)
drop function if exists public.meu_acesso();
create function public.meu_acesso() returns json language plpgsql security definer set search_path = public as $$
declare v public.membros;
begin
  select * into v from public.membros where email = public.meu_email();
  if not found then return null; end if;
  if not exists (select 1 from public.acessos where email = v.email and em > now() - interval '30 minutes') then
    insert into public.acessos (email) values (v.email);
  end if;
  return public.membro_json(v);
end $$;

-- nome da família pelo link (ecrã de arranque, antes do login): só o nome
create or replace function public.familia_nome_link(p_token text) returns text language sql stable security definer set search_path = public, extensions as
$$ select nome from public.familias where url_ativo and url_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') $$;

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
  select * into v_f from public.familias where url_ativo and url_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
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
    values (v_email, v_nome, 'membro', null, v_f.id, 'por_confirmar', v_f.url_hash, 'link da família')
    on conflict (email) do nothing;
  return json_build_object('estado', 'membro');
end $$;

-- diálogo inicial: só pessoas vivas da árvore da família DO UTILIZADOR (família do link, gravada ao entrar), sem as ocupadas
create or replace function public.pessoas_para_associar(p_q text) returns json language plpgsql stable security definer set search_path = public as $$
declare v public.membros; f public.familias; t text[];
begin
  select * into v from public.membros where email = public.meu_email();
  if not found then raise exception 'sem acesso'; end if;
  select * into f from public.familias where id = v.familia_id;
  if not found then raise exception 'sem família'; end if;
  t := array(select x from unnest(regexp_split_to_array(lower(trim(coalesce(p_q, ''))), '\s+')) x where length(x) > 0);
  if coalesce(array_length(t, 1), 0) = 0 then return '[]'; end if;
  return coalesce((
    with recursive
      asc_(id) as (select unnest(array_remove(array[f.casal_a, f.casal_b], null))
                   union select unnest(r.pa) from asc_ a join public.arvore_rel r on r.pessoa_id = a.id),
      desc_(id) as (select id from asc_ union select unnest(r.fl) from desc_ d join public.arvore_rel r on r.pessoa_id = d.id),
      amb(id) as (select id from desc_ union select unnest(r.cj) from desc_ d join public.arvore_rel r on r.pessoa_id = d.id)
    select json_agg(json_build_object('id', r.pessoa_id, 'n', r.nome, 'datas', r.datas, 'pais', r.pais) order by r.nome)
    from (select r.* from public.arvore_rel r join (select distinct id from amb) a on a.id = r.pessoa_id
          where r.vivo and (select bool_and(r.busca like '%' || x || '%') from unnest(t) x)
            and not exists (select 1 from public.membros m where m.pessoa_id = r.pessoa_id and m.email <> v.email)
          order by r.nome limit 20) r), '[]');
end $$;

-- ---------- gestão
create or replace function public.gestao_listar() returns json language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return json_build_object(
    'membros',  coalesce((select json_agg((public.membro_json(m)::jsonb || jsonb_build_object(
                    'ultimo', (select max(a.em) from public.acessos a where a.email = m.email),
                    'n_total', (select count(*) from public.acessos a where a.email = m.email),
                    'n_30', (select count(*) from public.acessos a where a.email = m.email and a.em > now() - interval '30 days')))::json order by m.nome) from public.membros m), '[]'),
    'familias', coalesce((select json_agg(json_build_object('id', f.id, 'nome', f.nome, 'ancora', f.ancora, 'casal_a', f.casal_a, 'casal_b', f.casal_b,
                  'url_ativo', f.url_ativo, 'tem_url', f.url_hash is not null, 'url_em', f.url_em, 'tem_codigo', f.codigo_hash is not null, 'codigo_em', f.codigo_em,
                  'n_membros', (select count(*) from public.membros m where m.familia_id = f.id),
                  'pelo_url', coalesce((select json_agg(json_build_object('email', m.email, 'nome', m.nome, 'em', m.added_at) order by m.added_at desc) from public.membros m where m.url_usado is not null and m.url_usado = f.url_hash), '[]'))
                  order by f.created_at) from public.familias f), '[]'),
    'pedidos',  coalesce((select json_agg(p order by p.created_at desc) from public.pedidos p where p.estado = 'pendente' and not exists (select 1 from public.membros m where m.email = p.email)), '[]'));
end $$;

-- altera um utilizador. Chaves: pessoa_id, familia_id, confirmar, recusar (a pessoa escolhida volta a vazio; o utilizador escolhe de novo)
drop function if exists public.gestao_membro(text, jsonb);
create function public.gestao_membro(p_email text, p jsonb) returns json language plpgsql security definer set search_path = public as $$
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
  if coalesce((p ->> 'recusar')::boolean, false) then
    if v.papel = 'gestor' then raise exception 'não se aplica ao gestor'; end if;
    v.pessoa_id := null; v.associacao := 'por_confirmar';
  end if;
  if coalesce((p ->> 'confirmar')::boolean, false) then
    if v.pessoa_id is null then raise exception 'falta a pessoa associada'; end if;
    v.associacao := 'confirmada';
    update public.pedidos set estado = 'aprovado', decided_at = now(), decided_by = public.meu_email() where email = v.email and estado = 'pendente';
  end if;
  update public.membros set pessoa_id = v.pessoa_id, familia_id = v.familia_id, associacao = v.associacao where email = v.email;
  return (select public.membro_json(m) from public.membros m where m.email = v.email);
end $$;

-- cria (p_id nulo) ou altera uma família: chaves nome, ancora, casal_b (cônjuge da âncora; vazio = sem casal)
create or replace function public.gestao_familia(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.familias; a text; b text;
begin
  perform public.exigir_gestor();
  if p_id is null then
    a := nullif(p ->> 'ancora', ''); b := nullif(p ->> 'casal_b', '');
    if a is null or coalesce(trim(p ->> 'nome'), '') = '' then raise exception 'faltam a âncora ou o nome'; end if;
    insert into public.familias (nome, ancora, casal_a, casal_b, created_by) values (trim(p ->> 'nome'), a, a, b, public.meu_email()) returning * into v;
    return v.id;
  end if;
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  a := case when p ? 'ancora' and coalesce(p ->> 'ancora', '') <> '' then p ->> 'ancora' else v.ancora end;
  b := case when p ? 'casal_b' then nullif(p ->> 'casal_b', '') when a <> v.ancora then null else v.casal_b end;
  update public.familias set nome = case when p ? 'nome' and coalesce(trim(p ->> 'nome'), '') <> '' then trim(p ->> 'nome') else nome end,
    ancora = a, casal_a = a, casal_b = b where id = p_id;
  return p_id;
end $$;

-- link novo: devolve-o UMA vez; fica só o hash
create or replace function public.familia_url(p_id uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text := translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_');
begin
  perform public.exigir_gestor();
  update public.familias set url_hash = encode(digest(t, 'sha256'), 'hex'), url_em = now(), url_ativo = true where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  return t;
end $$;

do $$ declare fn text; begin
  foreach fn in array array['meu_acesso()', 'pessoas_para_associar(text)', 'gestao_listar()', 'gestao_membro(text,jsonb)', 'gestao_familia(uuid,jsonb)', 'familia_url(uuid)', 'entrar_familia(text,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
revoke execute on function public.familia_nome_link(text) from public;
grant execute on function public.familia_nome_link(text) to anon, authenticated;
commit;
select 'ok' as gestao_v2_20261213;

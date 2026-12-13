-- Árvore da Família — migração 14/12/2026: entrada pelo URL PERMANENTE da família (Tiago 13/12 ~22:00, via Arquiteto).
--   * familias.slug (1.º e último nome da âncora, sem acentos, minúsculas, hífen; colisão → -2…); não muda sozinho; o gestor edita
--     e os antigos ficam em slugs_antigos (redirecionam). O URL deixa de ser segredo. Sai o link com token (url_hash só serve para
--     redirecionar links antigos; os segredos do link saem do Vault).
--   * Utilizador novo, depois do login: (a) pedir_validacao(slug) → pedido para o gestor (notify) · (b) entrar_codigo(slug, código)
--     → entra logo (5 erradas → 1 h, por email e IP).
--   * Ninguém lê a árvore sem pessoa escolhida: arvore_export e imagens passam a exigir tem_arvore() (membro com pessoa).
--   * Gestão: pedidos (a) na família com Validar (pessoa opcional; com pessoa fica confirmada) · Recusar.
begin;
create table if not exists bk.familias_20261214 as table public.familias;
create table if not exists bk.pedidos_20261214 as table public.pedidos;
revoke all on all tables in schema bk from public, anon, authenticated;

-- ---------- slug
alter table public.familias add column if not exists slug text unique;
alter table public.familias add column if not exists slugs_antigos text[] not null default '{}';
create or replace function public.slug_txt(t text) returns text language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(translate(coalesce(t, ''),
    'áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaaeeeeiiiiooooouuuucnaaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', '-', 'g'))
$$;
create or replace function public.slug_novo(p_ancora text, p_exceto uuid default null) returns text language plpgsql stable security definer set search_path = public as $$
declare w text[]; b text; s text; i int := 1;
begin
  w := regexp_split_to_array(trim(regexp_replace(regexp_replace(coalesce((select nome from public.arvore_rel where pessoa_id = p_ancora), p_ancora), '\(.*?\)', '', 'g'), '^D\.\s+', '')), '\s+');
  b := public.slug_txt(w[1] || case when array_length(w, 1) > 1 then ' ' || w[array_length(w, 1)] else '' end);
  if b = '' then b := 'familia'; end if;
  s := b;
  while exists (select 1 from public.familias where (slug = s or s = any(slugs_antigos)) and id is distinct from p_exceto) loop i := i + 1; s := b || '-' || i; end loop;
  return s;
end $$;
revoke execute on function public.slug_novo(text, uuid) from public, anon, authenticated;
update public.familias set slug = public.slug_novo(ancora, id) where slug is null;
alter table public.familias alter column slug set not null;

-- ---------- link com token: sai (o hash fica só para redirecionar links antigos)
do $$ declare s uuid; begin
  for s in select url_secret from public.familias where url_secret is not null loop delete from vault.secrets where id = s; end loop;
end $$;
alter table public.familias drop column if exists url_secret;
drop function if exists public.familia_url(uuid);
drop function if exists public.familia_desativar(uuid);
drop function if exists public.entrar_familia(text, text);
drop function if exists public.familia_nome_link(text);

-- ---------- pedidos por família
alter table public.pedidos add column if not exists familia_id uuid references public.familias(id) on delete set null;
alter table public.pedidos drop constraint if exists pedidos_estado_check;
alter table public.pedidos add constraint pedidos_estado_check check (estado in ('pendente', 'aprovado', 'bloqueado', 'recusado'));

-- ---------- leitura da árvore só com pessoa escolhida
create or replace function public.tem_arvore() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.membros where email = public.meu_email() and (pessoa_id is not null or papel = 'gestor')) $$;
drop policy if exists "arvore ler" on public.arvore_export;
create policy "arvore ler" on public.arvore_export for select to authenticated
  using ((camada = 'familia' and (select public.tem_arvore())) or (camada = 'gestor' and (select public.is_gestor())));
drop policy if exists "arvore imagens ler" on storage.objects;
create policy "arvore imagens ler" on storage.objects for select to authenticated
  using (bucket_id = 'arvore' and (select public.tem_arvore()));

-- ---------- antes do login (anónimo): só o nome da família e o slug certo
create or replace function public.familia_por_slug(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', nome, 'slug', slug) from public.familias
  where slug = lower(coalesce(p_slug, '')) or lower(coalesce(p_slug, '')) = any(slugs_antigos) limit 1
$$;
create or replace function public.familia_por_token(p_token text) returns text language sql stable security definer set search_path = public, extensions as
$$ select slug from public.familias where url_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') $$;

-- ---------- utilizador novo, depois do login
-- (a) pedido de validação: fica pendente na família; o notify avisa o gestor
create or replace function public.pedir_validacao(p_slug text) returns json language plpgsql security definer set search_path = public as $$
declare
  v_email text := public.meu_email();
  v_nome text := nullif(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name'), '');
  v public.pedidos; f public.familias;
begin
  if v_email = '' then raise exception 'sem sessão'; end if;
  if public.is_membro() then return json_build_object('estado', 'membro'); end if;
  select * into f from public.familias where slug = lower(coalesce(p_slug, '')) or lower(coalesce(p_slug, '')) = any(slugs_antigos) limit 1;
  select * into v from public.pedidos where email = v_email;
  if found and v.estado = 'bloqueado' then return json_build_object('estado', 'bloqueado'); end if;
  if not found then
    insert into public.pedidos (email, nome, user_id, familia_id) values (v_email, v_nome, auth.uid(), f.id) returning * into v;
  elsif v.estado <> 'pendente' or v.familia_id is distinct from f.id then
    update public.pedidos set estado = 'pendente', familia_id = coalesce(f.id, v.familia_id), notified_at = case when v.estado = 'pendente' then notified_at end,
      decided_at = null, decided_by = null where id = v.id returning * into v;
  end if;
  return json_build_object('estado', 'pendente', 'notificar', v.notified_at is null, 'familia', f.nome);
end $$;

-- estado do pedido de quem ainda não é membro (para o ecrã «à espera de validação»)
create or replace function public.meu_pedido() returns json language sql stable security definer set search_path = public as $$
  select json_build_object('estado', p.estado, 'familia', f.nome, 'em', p.created_at) from public.pedidos p left join public.familias f on f.id = p.familia_id
  where p.email = public.meu_email()
$$;

-- (b) código da família: entra logo (sem pessoa; escolhe-a a seguir)
create or replace function public.entrar_codigo(p_slug text, p_codigo text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := public.meu_email();
  v_nome text := nullif(coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() -> 'user_metadata' ->> 'name'), '');
  v_ip text := nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_ch text[]; v_bl timestamptz; v_f public.familias;
begin
  if v_email = '' then raise exception 'sem sessão'; end if;
  if public.is_membro() then return json_build_object('estado', 'membro'); end if;
  if exists (select 1 from public.pedidos where email = v_email and estado = 'bloqueado') then return json_build_object('estado', 'sem_acesso'); end if;
  v_ch := array_remove(array['e:' || v_email, case when v_ip is not null then 'ip:' || v_ip end], null);
  select max(bloqueado_ate) into v_bl from public.codigo_falhas where chave = any(v_ch) and bloqueado_ate > now();
  if v_bl is not null then return json_build_object('estado', 'bloqueado', 'ate', v_bl); end if;
  select * into v_f from public.familias where slug = lower(coalesce(p_slug, '')) or lower(coalesce(p_slug, '')) = any(slugs_antigos) limit 1;
  if not found then return json_build_object('estado', 'familia_invalida'); end if;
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
    values (v_email, v_nome, 'membro', null, v_f.id, 'por_confirmar', v_f.slug, 'código da família')
    on conflict (email) do nothing;
  update public.pedidos set estado = 'aprovado', decided_at = now(), decided_by = 'código da família' where email = v_email and estado = 'pendente';
  return json_build_object('estado', 'membro');
end $$;

-- ---------- gestão
-- Validar um pedido (a): fica membro da família do pedido (ou da escolhida); com pessoa → confirmada; sem pessoa → escolhe-a no 1.º uso
drop function if exists public.aprovar_pedido(uuid, text, uuid);
create function public.aprovar_pedido(p_id uuid, p_pessoa text default null, p_familia uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare v public.pedidos; fam uuid;
begin
  perform public.exigir_gestor();
  if p_pessoa is not null and p_pessoa !~ '^\d{7}$' then raise exception 'pessoa inválida'; end if;
  select * into v from public.pedidos where id = p_id and estado = 'pendente';
  if not found then raise exception 'pedido inexistente ou já decidido'; end if;
  fam := coalesce(p_familia, v.familia_id, (select id from public.familias order by created_at limit 1));
  insert into public.membros (email, nome, papel, pessoa_id, familia_id, associacao, added_by)
    values (v.email, v.nome, 'membro', p_pessoa, fam, case when p_pessoa is null then 'por_confirmar' else 'confirmada' end, public.meu_email())
    on conflict (email) do update set pessoa_id = coalesce(excluded.pessoa_id, public.membros.pessoa_id), familia_id = excluded.familia_id,
      associacao = case when excluded.pessoa_id is not null then 'confirmada' else public.membros.associacao end;
  update public.pedidos set estado = 'aprovado', decided_at = now(), decided_by = public.meu_email() where id = p_id;
end $$;

create or replace function public.recusar_pedido(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  update public.pedidos set estado = 'recusado', decided_at = now(), decided_by = public.meu_email() where id = p_id and estado = 'pendente';
  if not found then raise exception 'pedido inexistente ou já decidido'; end if;
end $$;

-- cria (p_id nulo) ou altera uma família: chaves nome, ancora, casal_b, slug (o antigo passa a slugs_antigos e redireciona)
create or replace function public.gestao_familia(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.familias; a text; b text; s text;
begin
  perform public.exigir_gestor();
  if p_id is null then
    a := nullif(p ->> 'ancora', ''); b := nullif(p ->> 'casal_b', '');
    if a is null or coalesce(trim(p ->> 'nome'), '') = '' then raise exception 'faltam a âncora ou o nome'; end if;
    insert into public.familias (nome, ancora, casal_a, casal_b, slug, created_by) values (trim(p ->> 'nome'), a, a, b, public.slug_novo(a), public.meu_email()) returning * into v;
    return v.id;
  end if;
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  if p ? 'slug' then
    s := public.slug_txt(p ->> 'slug');
    if s = '' then raise exception 'URL inválido'; end if;
    if s <> v.slug then
      if exists (select 1 from public.familias where id <> p_id and (slug = s or s = any(slugs_antigos))) then raise exception 'esse URL já é de outra família'; end if;
      update public.familias set slugs_antigos = array_append(array_remove(slugs_antigos, s), v.slug), slug = s where id = p_id;
    end if;
  end if;
  a := case when p ? 'ancora' and coalesce(p ->> 'ancora', '') <> '' then p ->> 'ancora' else v.ancora end;
  b := case when p ? 'casal_b' then nullif(p ->> 'casal_b', '') when a <> v.ancora then null else v.casal_b end;
  update public.familias set nome = case when p ? 'nome' and coalesce(trim(p ->> 'nome'), '') <> '' then trim(p ->> 'nome') else nome end,
    ancora = a, casal_a = a, casal_b = b where id = p_id;
  return p_id;
end $$;

create or replace function public.gestao_listar() returns json language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return json_build_object(
    'membros',  coalesce((select json_agg((public.membro_json(m)::jsonb || jsonb_build_object(
                    'ultimo', (select max(a.em) from public.acessos a where a.email = m.email),
                    'n_total', (select count(*) from public.acessos a where a.email = m.email),
                    'n_30', (select count(*) from public.acessos a where a.email = m.email and a.em > now() - interval '30 days')))::json order by m.nome) from public.membros m), '[]'),
    'familias', coalesce((select json_agg(json_build_object('id', f.id, 'nome', f.nome, 'ancora', f.ancora, 'casal_a', f.casal_a, 'casal_b', f.casal_b,
                  'slug', f.slug, 'slugs_antigos', f.slugs_antigos, 'tem_codigo', f.codigo_hash is not null, 'codigo_em', f.codigo_em,
                  'codigo', case when f.codigo_secret is not null then public.ler_segredo(f.codigo_secret) end,
                  'n_membros', (select count(*) from public.membros m where m.familia_id = f.id))
                  order by f.created_at) from public.familias f), '[]'),
    'pedidos',  coalesce((select json_agg(p order by p.created_at desc) from public.pedidos p where p.estado = 'pendente' and not exists (select 1 from public.membros m where m.email = p.email)), '[]'));
end $$;

do $$ declare fn text; begin
  foreach fn in array array['pedir_validacao(text)', 'meu_pedido()', 'entrar_codigo(text,text)', 'aprovar_pedido(uuid,text,uuid)', 'recusar_pedido(uuid)', 'gestao_familia(uuid,jsonb)', 'gestao_listar()'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
revoke execute on function public.familia_por_slug(text) from public;
revoke execute on function public.familia_por_token(text) from public;
grant execute on function public.familia_por_slug(text) to anon, authenticated;
grant execute on function public.familia_por_token(text) to anon, authenticated;
revoke execute on function public.tem_arvore() from public, anon;
grant execute on function public.tem_arvore() to authenticated;
commit;
select slug, nome from public.familias order by created_at;

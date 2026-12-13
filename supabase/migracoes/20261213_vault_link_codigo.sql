-- Árvore da Família — migração 13/12/2026 (4): o link e o código de cada família ficam recuperáveis, cifrados no Supabase Vault
-- (Tiago 21:45, via Arquiteto). A verificação continua pelo hash (url_hash, codigo_hash). Só o gestor os lê, pela gestao_listar.
-- Os que já existem só em hash não se recuperam: a Gestão mostra «gerar de novo para poder ver».
begin;
alter table public.familias add column if not exists url_secret uuid;
alter table public.familias add column if not exists codigo_secret uuid;

-- guarda (ou substitui) um segredo no Vault e devolve o id
create or replace function public.guardar_segredo(p_id uuid, p_valor text, p_desc text) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if p_id is not null and exists (select 1 from vault.secrets where id = p_id) then
    perform vault.update_secret(p_id, p_valor);
    return p_id;
  end if;
  return vault.create_secret(p_valor, null, p_desc);
end $$;
revoke execute on function public.guardar_segredo(uuid, text, text) from public, anon, authenticated;

create or replace function public.ler_segredo(p_id uuid) returns text language sql stable security definer set search_path = public as
$$ select decrypted_secret from vault.decrypted_secrets where id = p_id $$;
revoke execute on function public.ler_segredo(uuid) from public, anon, authenticated;

create or replace function public.familia_url(p_id uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text := translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_'); v public.familias;
begin
  perform public.exigir_gestor();
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  update public.familias set url_hash = encode(digest(t, 'sha256'), 'hex'), url_em = now(), url_ativo = true,
    url_secret = public.guardar_segredo(v.url_secret, t, 'link da família ' || p_id) where id = p_id;
  return t;
end $$;

create or replace function public.familia_codigo(p_id uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; b bytea := gen_random_bytes(8); i int; v public.familias;
begin
  perform public.exigir_gestor();
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  for i in 0..7 loop c := c || substr(a, 1 + (get_byte(b, i) % 32), 1); end loop;
  update public.familias set codigo_hash = crypt(c, gen_salt('bf', 10)), codigo_em = now(),
    codigo_secret = public.guardar_segredo(v.codigo_secret, substr(c, 1, 4) || '-' || substr(c, 5, 4), 'código da família ' || p_id) where id = p_id;
  return substr(c, 1, 4) || '-' || substr(c, 5, 4);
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
                  'url_ativo', f.url_ativo, 'tem_url', f.url_hash is not null, 'url_em', f.url_em, 'tem_codigo', f.codigo_hash is not null, 'codigo_em', f.codigo_em,
                  'url_token', case when f.url_secret is not null then public.ler_segredo(f.url_secret) end,
                  'codigo', case when f.codigo_secret is not null then public.ler_segredo(f.codigo_secret) end,
                  'n_membros', (select count(*) from public.membros m where m.familia_id = f.id),
                  'pelo_url', coalesce((select json_agg(json_build_object('email', m.email, 'nome', m.nome, 'em', m.added_at) order by m.added_at desc) from public.membros m where m.url_usado is not null and m.url_usado = f.url_hash), '[]'))
                  order by f.created_at) from public.familias f), '[]'),
    'pedidos',  coalesce((select json_agg(p order by p.created_at desc) from public.pedidos p where p.estado = 'pendente' and not exists (select 1 from public.membros m where m.email = p.email)), '[]'));
end $$;

do $$ declare fn text; begin
  foreach fn in array array['familia_url(uuid)', 'familia_codigo(uuid)', 'gestao_listar()'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
commit;
select 'ok' as vault_20261213;

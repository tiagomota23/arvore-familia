-- 14/12 (Tiago 13/12 ~22:05–22:15): nome da família com a mulher primeiro; endereço = ‹nome dela›-‹nome dele›-‹apelido› tirado do NOME DA FAMÍLIA;
-- códigos gerados automaticamente (8 caracteres sem 0/O/1/I/L) no Vault e editáveis pelo gestor. Os endereços atuais passam a antigos (redirecionam).
begin;
create table if not exists bk.familias_20261214b as table public.familias;
revoke all on all tables in schema bk from public, anon, authenticated;

-- endereço a partir do nome da família: «Família de Catarina e Tiago Mota» → catarina-tiago-mota
create or replace function public.slug_de_nome(p_nome text, p_exceto uuid default null) returns text language plpgsql stable security definer set search_path = public as $$
declare b text; s text; i int := 1;
begin
  b := public.slug_txt(regexp_replace(coalesce(p_nome, ''), '^\s*fam[ií]lia\s+d[aeo]s?\s+', '', 'i'));
  b := regexp_replace(b, '-e-', '-');
  if b = '' then b := 'familia'; end if;
  s := b;
  while exists (select 1 from public.familias where (slug = s or s = any(slugs_antigos)) and id is distinct from p_exceto) loop i := i + 1; s := b || '-' || i; end loop;
  return s;
end $$;
revoke execute on function public.slug_de_nome(text, uuid) from public, anon, authenticated;

-- código: gerado (fácil de ditar) ou escrito pelo gestor (≥ 6 letras/números); guarda hash (para entrar) e valor no Vault (para o gestor ver)
create or replace function public.gerar_codigo() returns text language plpgsql volatile set search_path = public, extensions as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text := ''; b bytea := gen_random_bytes(8); i int;
begin
  for i in 0..7 loop c := c || substr(a, 1 + (get_byte(b, i) % length(a)), 1); end loop;
  return substr(c, 1, 4) || '-' || substr(c, 5, 4);
end $$;
create or replace function public.definir_codigo(p_id uuid, p_codigo text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare n text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')); v public.familias; mostra text;
begin
  if length(n) < 6 or length(n) > 20 then raise exception 'o código tem de ter entre 6 e 20 letras ou números'; end if;
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  mostra := upper(trim(p_codigo));
  update public.familias set codigo_hash = crypt(n, gen_salt('bf', 10)), codigo_em = now(),
    codigo_secret = public.guardar_segredo(v.codigo_secret, mostra, 'código da família ' || p_id) where id = p_id;
  return mostra;
end $$;
revoke execute on function public.gerar_codigo() from public, anon, authenticated;
revoke execute on function public.definir_codigo(uuid, text) from public, anon, authenticated;

drop function if exists public.familia_codigo(uuid);
create or replace function public.familia_codigo(p_id uuid, p_codigo text default null) returns text language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return public.definir_codigo(p_id, coalesce(nullif(trim(p_codigo), ''), public.gerar_codigo()));
end $$;
revoke execute on function public.familia_codigo(uuid, text) from public, anon;
grant execute on function public.familia_codigo(uuid, text) to authenticated;

-- nomes com a mulher primeiro (Belarmino: a mulher é Celeste) e endereços novos; os atuais ficam como antigos
update public.familias set nome = case slug
    when 'tiago-mota' then 'Família de Catarina e Tiago Mota'
    when 'belarmino-albuquerque' then 'Família de Celeste e Belarmino Albuquerque'
    when 'irineu-mota' then 'Família de Natalina e Irineu Mota'
    when 'antonio-lourenco' then 'Família de Fátima e António Lourenço'
    when 'luis-macedo' then 'Família de Judite e Luís Macedo' else nome end
  where slug in ('tiago-mota', 'belarmino-albuquerque', 'irineu-mota', 'antonio-lourenco', 'luis-macedo');
do $$ declare f public.familias; s text; begin
  for f in select * from public.familias order by created_at loop
    s := public.slug_de_nome(f.nome, f.id);
    if s <> f.slug then update public.familias set slugs_antigos = array_append(array_remove(slugs_antigos, s), f.slug), slug = s where id = f.id; end if;
    perform public.definir_codigo(f.id, public.gerar_codigo());   -- todas com código novo (os antigos só em hash nunca foram usados)
  end loop;
end $$;

-- família nova: endereço e código automáticos
create or replace function public.gestao_familia(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.familias; a text; b text; s text;
begin
  perform public.exigir_gestor();
  if p_id is null then
    a := nullif(p ->> 'ancora', ''); b := nullif(p ->> 'casal_b', '');
    if a is null or coalesce(trim(p ->> 'nome'), '') = '' then raise exception 'faltam a âncora ou o nome'; end if;
    insert into public.familias (nome, ancora, casal_a, casal_b, slug, created_by)
      values (trim(p ->> 'nome'), a, a, b, public.slug_de_nome(trim(p ->> 'nome')), public.meu_email()) returning * into v;
    perform public.definir_codigo(v.id, public.gerar_codigo());
    return v.id;
  end if;
  select * into v from public.familias where id = p_id;
  if not found then raise exception 'família inexistente'; end if;
  if p ? 'slug' then
    s := public.slug_txt(p ->> 'slug');
    if s = '' then raise exception 'endereço inválido'; end if;
    if s <> v.slug then
      if exists (select 1 from public.familias where id <> p_id and (slug = s or s = any(slugs_antigos))) then raise exception 'esse endereço já é de outra família'; end if;
      update public.familias set slugs_antigos = array_append(array_remove(slugs_antigos, s), v.slug), slug = s where id = p_id;
    end if;
  end if;
  a := case when p ? 'ancora' and coalesce(p ->> 'ancora', '') <> '' then p ->> 'ancora' else v.ancora end;
  b := case when p ? 'casal_b' then nullif(p ->> 'casal_b', '') when a <> v.ancora then null else v.casal_b end;
  update public.familias set nome = case when p ? 'nome' and coalesce(trim(p ->> 'nome'), '') <> '' then trim(p ->> 'nome') else nome end,
    ancora = a, casal_a = a, casal_b = b where id = p_id;
  return p_id;
end $$;

-- a Gestão mostra o endereço proposto quando o nome muda (o endereço não muda sozinho)
create or replace function public.gestao_listar() returns json language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return json_build_object(
    'membros',  coalesce((select json_agg((public.membro_json(m)::jsonb || jsonb_build_object(
                    'ultimo', (select max(a.em) from public.acessos a where a.email = m.email),
                    'n_total', (select count(*) from public.acessos a where a.email = m.email),
                    'n_30', (select count(*) from public.acessos a where a.email = m.email and a.em > now() - interval '30 days')))::json order by m.nome) from public.membros m), '[]'),
    'familias', coalesce((select json_agg(json_build_object('id', f.id, 'nome', f.nome, 'ancora', f.ancora, 'casal_a', f.casal_a, 'casal_b', f.casal_b,
                  'slug', f.slug, 'slugs_antigos', f.slugs_antigos, 'slug_sugerido', public.slug_de_nome(f.nome, f.id),
                  'tem_codigo', f.codigo_hash is not null, 'codigo_em', f.codigo_em,
                  'codigo', case when f.codigo_secret is not null then public.ler_segredo(f.codigo_secret) end,
                  'n_membros', (select count(*) from public.membros m where m.familia_id = f.id))
                  order by f.created_at) from public.familias f), '[]'),
    'pedidos',  coalesce((select json_agg(p order by p.created_at desc) from public.pedidos p where p.estado = 'pendente' and not exists (select 1 from public.membros m where m.email = p.email)), '[]'));
end $$;
commit;
select slug, nome, slugs_antigos, codigo_hash is not null as tem_codigo, codigo_secret is not null as no_vault from public.familias order by created_at;

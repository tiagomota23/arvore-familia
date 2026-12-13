-- Árvore da Família — migração 13/12/2026 (2): contribuições dos utilizadores (spec: Correspondências/work/contribuicoes_utilizadores_spec.md).
-- A webapp NÃO escreve na árvore: grava a contribuição aqui; o importador (arvore/bd/importa_contribuicoes.py, chave de serviço)
-- leva-a à fila do Decidor, que decide; o build, o exportador e a webapp seguem como em tudo o resto.
--   * arvore_rel: pais, cônjuges, filhos e irmãos de cada pessoa, escrita pelo tools/exportar.py — o servidor calcula o âmbito a partir dela.
--   * contribuicoes: só por RPC. O utilizador (membro com associação confirmada) só contribui sobre a Pessoa associada, cônjuges, filhos,
--     pais e irmãos (meios-irmãos incluídos); pessoas novas só como familiar direto da Pessoa associada. O gestor não tem limite.
--   * Estados: pendente | bloqueada_revisao («bloqueada — enviada para revisão») | aceite | rejeitada | revertida.

begin;

create table if not exists public.arvore_rel (
  pessoa_id text primary key,
  pa        text[] not null default '{}',
  cj        text[] not null default '{}',
  fl        text[] not null default '{}',
  ir        text[] not null default '{}',
  versao    text
);
alter table public.arvore_rel enable row level security;

create table if not exists public.contribuicoes (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  autor_pessoa text,                          -- Pessoa associada do autor quando contribuiu
  pessoa_id    text,                          -- pessoa a que diz respeito (em nova_pessoa: a pessoa a quem a nova se liga)
  op           text not null check (op in ('novo', 'editar', 'remover', 'nova_pessoa')),
  item_id      text,                          -- facto editado ou a remover
  facto        jsonb,                         -- {tipo, data, local, valor, desc}
  antes        jsonb,                         -- o facto como estava (editar / remover)
  nova_pessoa  jsonb,                         -- {relacao, nome, sexo, nascimento:{data,local}, obito:{data,local}}
  nota         text,
  aviso        text,                          -- bloqueio previsto pelo cliente (fonte oficial + valor)
  estado       text not null default 'pendente' check (estado in ('pendente', 'bloqueada_revisao', 'aceite', 'rejeitada', 'revertida')),
  razao        text,
  created_at   timestamptz not null default now(),
  importado_em timestamptz,
  decidido_em  timestamptz,
  decidido_por text
);
alter table public.contribuicoes enable row level security;
create index if not exists contribuicoes_email on public.contribuicoes (email, created_at desc);
create index if not exists contribuicoes_estado on public.contribuicoes (estado);

-- âmbito: a própria pessoa, pais, cônjuges, filhos e irmãos (pelos irmãos do build e pelos filhos dos pais: meios-irmãos)
create or replace function public.no_ambito(p_ego text, p_alvo text) returns boolean language sql stable security definer set search_path = public as $$
  select p_ego is not null and p_alvo is not null and (p_ego = p_alvo
    or exists (select 1 from public.arvore_rel r where r.pessoa_id = p_ego and (p_alvo = any(r.pa) or p_alvo = any(r.cj) or p_alvo = any(r.fl) or p_alvo = any(r.ir)))
    or exists (select 1 from public.arvore_rel r join public.arvore_rel q on q.pessoa_id = any(r.pa) where r.pessoa_id = p_ego and p_alvo = any(q.fl)))
$$;
revoke execute on function public.no_ambito(text, text) from public, anon, authenticated;

create or replace function public.contribuir(p_op text, p_pessoa text, p_item text default null, p_facto jsonb default null, p_antes jsonb default null,
                                             p_nova jsonb default null, p_nota text default null, p_aviso text default null) returns json
language plpgsql security definer set search_path = public as $$
declare v public.membros; g boolean; c public.contribuicoes;
begin
  select * into v from public.membros where email = public.meu_email();
  if not found then raise exception 'sem acesso'; end if;
  g := v.papel = 'gestor';
  if not g and (v.pessoa_id is null or v.associacao <> 'confirmada') then raise exception 'a sua Pessoa associada ainda não foi confirmada pelo gestor'; end if;
  if p_op not in ('novo', 'editar', 'remover', 'nova_pessoa') then raise exception 'operação inválida'; end if;
  if coalesce(p_pessoa, '') !~ '^\d{7}$' then raise exception 'pessoa inválida'; end if;
  if not exists (select 1 from public.arvore_rel where pessoa_id = p_pessoa) then raise exception 'pessoa inexistente na árvore'; end if;
  if p_op = 'nova_pessoa' then
    if not g and p_pessoa <> v.pessoa_id then raise exception 'só pode acrescentar familiares diretos da sua Pessoa associada'; end if;
    if coalesce(p_nova ->> 'relacao', '') not in ('conjuge', 'filho', 'pai', 'mae', 'irmao') then raise exception 'relação inválida'; end if;
    if coalesce(trim(p_nova ->> 'nome'), '') = '' then raise exception 'falta o nome'; end if;
  else
    if not g and not public.no_ambito(v.pessoa_id, p_pessoa) then raise exception 'fora do seu âmbito (só a Pessoa associada, cônjuges, filhos, pais e irmãos)'; end if;
    if p_op in ('editar', 'remover') and coalesce(p_item, '') = '' then raise exception 'falta o facto'; end if;
    if p_op in ('novo', 'editar') and coalesce(trim(p_facto ->> 'tipo'), '') = '' then raise exception 'falta o tipo de facto'; end if;
  end if;
  if length(coalesce(p_facto::text, '') || coalesce(p_antes::text, '') || coalesce(p_nova::text, '') || coalesce(p_nota, '') || coalesce(p_aviso, '')) > 20000 then raise exception 'contribuição demasiado grande'; end if;
  if (select count(*) from public.contribuicoes where email = v.email and created_at > now() - interval '1 day') >= 200 then raise exception 'limite diário de contribuições atingido'; end if;
  insert into public.contribuicoes (email, autor_pessoa, pessoa_id, op, item_id, facto, antes, nova_pessoa, nota, aviso, estado)
    values (v.email, v.pessoa_id, p_pessoa, p_op, nullif(p_item, ''), p_facto, p_antes, p_nova, nullif(trim(p_nota), ''), nullif(trim(p_aviso), ''),
            case when nullif(trim(p_aviso), '') is not null then 'bloqueada_revisao' else 'pendente' end)
    returning * into c;
  return row_to_json(c);
end $$;

create or replace function public.minhas_contribuicoes() returns json language sql stable security definer set search_path = public as
$$ select coalesce(json_agg(c order by c.created_at desc), '[]') from public.contribuicoes c where c.email = public.meu_email() $$;

create or replace function public.gestao_contribuicoes() returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  return coalesce((select json_agg(c order by c.created_at desc) from (select * from public.contribuicoes order by created_at desc limit 1000) c), '[]');
end $$;

create or replace function public.reverter_contribuicao(p_id uuid, p_razao text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestor();
  update public.contribuicoes set estado = 'revertida', razao = coalesce(nullif(trim(p_razao), ''), 'revertida pelo gestor'), decidido_em = now(), decidido_por = public.meu_email() where id = p_id;
  if not found then raise exception 'contribuição inexistente'; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['contribuir(text,text,text,jsonb,jsonb,jsonb,text,text)', 'minhas_contribuicoes()', 'gestao_contribuicoes()', 'reverter_contribuicao(uuid,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on public.arvore_rel, public.contribuicoes from anon, authenticated;
grant all on public.arvore_rel, public.contribuicoes to service_role;

commit;
select 'ok' as contribuicoes_20261213;

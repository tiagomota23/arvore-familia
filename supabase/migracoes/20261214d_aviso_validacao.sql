-- 14/12 (Tiago): email ao gestor sempre que alguém fica à espera de validação, um por pedido.
-- (b) quem entra com o código e escolhe a pessoa: associar_me regista o pedido pendente com a família e só o volta a
-- notificar quando é uma escolha nova (antes sem pessoa: primeira vez ou depois de o gestor recusar), não ao trocar de pessoa.
-- (a) e (c) já estavam em pedir_validacao (recusado → pendente limpa notified_at; pendente repetido não).
begin;
create or replace function public.associar_me(p_pessoa text, p_nome text default null) returns json
language plpgsql security definer set search_path = public as $$
declare v public.membros; nova boolean;
begin
  select * into v from public.membros where email = public.meu_email();
  if not found then raise exception 'sem acesso'; end if;
  if v.pessoa_id is not null and v.associacao = 'confirmada' then raise exception 'a associação já foi confirmada pelo gestor'; end if;
  if coalesce(p_pessoa, '') !~ '^\d{7}$' then raise exception 'pessoa inválida'; end if;
  if exists (select 1 from public.membros where pessoa_id = p_pessoa and email <> v.email) then raise exception 'essa pessoa já está associada a outro utilizador'; end if;
  nova := v.pessoa_id is null;
  update public.membros set pessoa_id = p_pessoa, associacao = 'por_confirmar' where email = v.email;
  insert into public.pedidos (email, nome, user_id, pessoa_id, pessoa_nome, familia_id, estado)
    values (v.email, v.nome, auth.uid(), p_pessoa, p_nome, v.familia_id, 'pendente')
    on conflict (email) do update set pessoa_id = excluded.pessoa_id, pessoa_nome = excluded.pessoa_nome, familia_id = excluded.familia_id, estado = 'pendente',
      notified_at = case when nova or public.pedidos.estado <> 'pendente' then null else public.pedidos.notified_at end, decided_at = null, decided_by = null;
  return json_build_object('estado', 'por_confirmar', 'notificar', nova);
end $$;
revoke execute on function public.associar_me(text, text) from public, anon;
grant execute on function public.associar_me(text, text) to authenticated;
commit;
select 'ok' as aviso_validacao;

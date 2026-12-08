-- Backup do esquema da tabela public.respostas e das regras de acesso, antes do DROP (08/12/2026).
-- Tinha 0 linhas (verificado com a service_role, content-range */0). Retirada por regra do Tiago:
-- a webapp é só visualizador; as decisões ficam no artifact. Para repor, correr este ficheiro no SQL Editor.

-- ---------- respostas do gestor à fila de decisões (equivalente à coleção «respostas» do artifact)
create table if not exists public.respostas (
  item_id       text primary key,
  decisao       text not null check (decisao in ('aprovado', 'rejeitado', 'adiado')),
  nota          text not null default '',
  ts            timestamptz not null default now(),
  registada     boolean not null default false,       -- o Arquiteto marca true depois de correr decide.py
  registada_em  timestamptz,
  quem          text,
  ids           jsonb,
  texto         text,
  categoria     text
);
alter table public.respostas enable row level security;
drop policy if exists "respostas gestor" on public.respostas;
create policy "respostas gestor" on public.respostas for all to authenticated
  using ((select public.is_gestor())) with check ((select public.is_gestor()));
-- carimbo: quem e quando; uma resposta mudada pelo gestor volta a «por registar»
create or replace function public.respostas_carimbo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.meu_email() <> '' then          -- pedido do browser (gestor); a service_role (Arquiteto) não tem email
    new.quem := public.meu_email();
    new.ts := now();
    if tg_op = 'INSERT' or new.decisao is distinct from old.decisao or new.nota is distinct from old.nota then
      new.registada := false; new.registada_em := null;
    else
      new.registada := old.registada; new.registada_em := old.registada_em;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists respostas_carimbo on public.respostas;
create trigger respostas_carimbo before insert or update on public.respostas for each row execute function public.respostas_carimbo();
grant select, insert, update on public.respostas to authenticated;

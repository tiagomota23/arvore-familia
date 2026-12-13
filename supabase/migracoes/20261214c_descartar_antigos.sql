-- 14/12 (Tiago): descartar os endereços antigos (tiago-mota, belarmino-albuquerque, irineu-mota, antonio-lourenco, luis-macedo)
-- e os links com token (?familia=TOKEN). O redirecionamento de slugs_antigos fica só para edições futuras do gestor.
begin;
create table if not exists bk.familias_20261214c as table public.familias;
revoke all on all tables in schema bk from public, anon, authenticated;
update public.familias set slugs_antigos = '{}';
drop function if exists public.familia_por_token(text);
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc ilike '%url_hash%') then
    update public.familias set url_hash = null, url_em = null;      -- ainda referido por alguma função: só se apaga o valor
  else
    alter table public.familias drop column if exists url_hash, drop column if exists url_em, drop column if exists url_ativo;
  end if;
end $$;
commit;
select slug, slugs_antigos, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'familias' and column_name like 'url%') as colunas_url,
  (select string_agg(p.proname, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc ilike '%url_hash%') as funcoes_url
from public.familias order by created_at;

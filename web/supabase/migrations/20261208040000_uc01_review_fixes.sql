-- UC01: correções da revisão da develop.
-- 1. service_role com permissões padrão do Supabase (todas, inclusive truncate), nunca definidas por nós
-- 2. nome do perfil aceitava espaços sem limite e caracteres de controle
-- 3. funções de gatilho executáveis por visitante e estudante

-- ---------------------------------------------------------------------------
-- 1. service_role: a chave de serviço, usada só no servidor (ex.: enviar push).
-- Ignora o RLS por definição; o que ela pode fazer fica restrito ao código do servidor.
-- Sem truncate: nem o servidor apaga tudo de uma vez.
-- revoke all antes do grant: o estado final não depende do que o Supabase dá por padrão.
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.study_groups, public.group_members from service_role;
grant select, insert, update, delete
  on public.profiles, public.study_groups, public.group_members
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. Nome do perfil: até 60 caracteres no total, não vazio e sem caracteres de controle
-- (quebra de linha, tab, bipe...). Antes, 60 letras + 500 espaços passavam.
-- ---------------------------------------------------------------------------

alter table public.profiles drop constraint profiles_display_name_check;
alter table public.profiles add constraint profiles_display_name_check check (
  char_length(display_name) <= 60
  and btrim(display_name) <> ''
  and display_name !~ '[[:cntrl:]]'
);

-- O nome vindo do Google passa a ser limpo do mesmo jeito antes de gravar.
create or replace function private.profile_name(p_meta jsonb, p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(coalesce(
    nullif(btrim(regexp_replace(p_meta ->> 'full_name', '[[:cntrl:]]', '', 'g')), ''),
    nullif(btrim(regexp_replace(p_meta ->> 'name', '[[:cntrl:]]', '', 'g')), ''),
    split_part(p_email, '@', 1)
  )), 60);
$$;

revoke all on function private.profile_name(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Funções de gatilho: só o banco chama.
-- ---------------------------------------------------------------------------

revoke all on function private.set_updated_at() from public, anon, authenticated;

-- Criada pelo próprio Supabase quando "Enable RLS on new tables automatically" está ligado.
-- Existe nos projetos da nuvem, não no Supabase local: por isso a checagem.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

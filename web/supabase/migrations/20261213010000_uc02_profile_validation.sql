-- UC02 (#17): valida o fuso horário e a foto do perfil.
-- 1. timezone precisa existir em pg_timezone_names (um fuso inválido quebra o cálculo de datas)
-- 2. avatar_url só aceita https de foto do Google (uma URL de fora faz o navegador do outro abrir um endereço
--    escolhido por quem editou o perfil, e revela o IP dele)
--
-- A foto no Storage entra na #18, junto com o bucket privado: ela será guardada como caminho do arquivo
-- (não como URL) e a regra desta migration será estendida lá.

-- ---------------------------------------------------------------------------
-- Regra da foto: https://lhN.googleusercontent.com/<caminho>. O caminho só aceita letras, números e
-- . _ ~ % / = + : ? & - (sem @, espaço, \, # nem quebra de linha), então não há como esconder outro host.
-- ---------------------------------------------------------------------------

create or replace function private.is_google_photo_url(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_url ~ '^https://lh[0-9]{1,2}\.googleusercontent\.com/[A-Za-z0-9._~%/=+:?&-]+$'
     and char_length(p_url) <= 2048;
$$;

revoke all on function private.is_google_photo_url(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dados que já existem: o que não passa na regra vira foto vazia / fuso de São Paulo.
-- (Sem isso, o gatilho abaixo recusaria qualquer edição futura desses perfis.)
-- ---------------------------------------------------------------------------

update public.profiles
set avatar_url = null
where avatar_url is not null and not private.is_google_photo_url(avatar_url);

update public.profiles p
set timezone = 'America/Sao_Paulo'
where not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p.timezone);

-- ---------------------------------------------------------------------------
-- Gatilho: vale para qualquer papel, inclusive o dono do banco e a chave de serviço.
-- (Um CHECK não pode consultar pg_timezone_names.) Só confere o que mudou: uma atualização do banco de
-- fusos do Postgres não trava a edição de outros campos.
-- ---------------------------------------------------------------------------

create or replace function private.validate_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
     and new.avatar_url is not null
     and not private.is_google_photo_url(new.avatar_url) then
    raise exception 'avatar_url precisa ser uma URL https de foto do Google'
      using errcode = 'check_violation';
  end if;

  if (tg_op = 'INSERT' or new.timezone is distinct from old.timezone)
     and not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = new.timezone) then
    raise exception 'timezone precisa ser um fuso horário válido (pg_timezone_names)'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_profile() from public, anon, authenticated;

create trigger profiles_validate
  before insert or update of avatar_url, timezone on public.profiles
  for each row execute function private.validate_profile();

-- ---------------------------------------------------------------------------
-- Novo usuário: a foto do Google só entra se passar na regra. Sem isso, um cadastro com foto fora do
-- padrão faria o gatilho acima recusar o perfil e travaria o login.
-- ---------------------------------------------------------------------------

create or replace function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar text := new.raw_user_meta_data ->> 'avatar_url';
begin
  if not coalesce(private.is_google_photo_url(v_avatar), false) then
    v_avatar := null;
  end if;

  insert into public.profiles (user_id, display_name, avatar_url)
  values (new.id, private.profile_name(new.raw_user_meta_data, new.email), v_avatar)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.create_profile() from public, anon, authenticated;

-- UC01 (#11): perfil de cada usuário.
-- Nome e foto vêm do Google no primeiro login; cada um altera só o próprio perfil.
-- Quem está no mesmo grupo de estudo vê o perfil do outro.

-- Atualiza updated_at em qualquer alteração. Reaproveitado pelas próximas tabelas.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabela
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- btrim: um nome só com espaços conta como vazio
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
  timezone text not null default 'America/Sao_Paulo' check (char_length(timezone) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Permissões e RLS
-- Perfil é criado pelo trigger e nunca apagado pelo app. Só três colunas são editáveis.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;

revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, timezone) on public.profiles to authenticated;

create policy "read own profile and group members"
  on public.profiles for select
  to authenticated
  using (
    (select private.is_allowed())
    and (user_id = (select auth.uid()) or private.shares_group(user_id))
  );

create policy "update own profile"
  on public.profiles for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Novo usuário: cria o perfil com nome e foto do Google
-- ---------------------------------------------------------------------------

create or replace function private.profile_name(p_meta jsonb, p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(
    nullif(btrim(p_meta ->> 'full_name'), ''),
    nullif(btrim(p_meta ->> 'name'), ''),
    split_part(p_email, '@', 1)
  ), 60);
$$;

revoke all on function private.profile_name(jsonb, text) from public, anon, authenticated;

create or replace function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name, avatar_url)
  values (
    new.id,
    private.profile_name(new.raw_user_meta_data, new.email),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.create_profile() from public, anon, authenticated;

create trigger create_profile
  after insert on auth.users
  for each row execute function private.create_profile();

-- Quem já tinha conta liberada antes desta migration ganha perfil também.
insert into public.profiles (user_id, display_name, avatar_url)
select u.id, private.profile_name(u.raw_user_meta_data, u.email), u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
where private.is_email_allowed(u.email)
on conflict (user_id) do nothing;

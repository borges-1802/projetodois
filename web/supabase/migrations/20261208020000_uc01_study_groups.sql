-- UC01 (#10): grupo de estudo e membros.
-- Define quem enxerga quem: as tabelas futuras usam private.shares_group() nas políticas.
-- Grupos e membros são geridos pelo painel nesta versão; o cliente só lê.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

-- Só um grupo padrão: é nele que os novos usuários liberados entram.
create unique index study_groups_one_default on public.study_groups (is_default) where is_default;

create table public.group_members (
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,                  -- saiu do grupo = perde acesso, sem apagar a linha
  primary key (group_id, user_id)
);

create index group_members_user_id_idx on public.group_members (user_id);

-- ---------------------------------------------------------------------------
-- Funções usadas nas políticas
-- security definer: leem group_members sem passar pelo RLS dela (evita recursão).
-- ---------------------------------------------------------------------------

-- A pessoa logada é membro ativo do grupo?
create or replace function private.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members m
    where m.group_id = p_group_id
      and m.user_id = auth.uid()
      and m.left_at is null
  );
$$;

-- A pessoa logada e p_other_user estão juntas em algum grupo ativo?
create or replace function private.shares_group(p_other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members me
    join public.group_members other on other.group_id = me.group_id
    where me.user_id = auth.uid()
      and other.user_id = p_other_user
      and me.left_at is null
      and other.left_at is null
  );
$$;

revoke all on function private.is_group_member(uuid) from public, anon;
revoke all on function private.shares_group(uuid) from public, anon;
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.shares_group(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Permissões e RLS
-- O projeto não dá acesso automático a tabelas novas: liberamos só a leitura.
-- ---------------------------------------------------------------------------

alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;

revoke all on public.study_groups, public.group_members from public, anon, authenticated;
grant select on public.study_groups, public.group_members to authenticated;

create policy "members read their groups"
  on public.study_groups for select
  to authenticated
  using ((select private.is_allowed()) and private.is_group_member(id));

create policy "members read members of their groups"
  on public.group_members for select
  to authenticated
  using ((select private.is_allowed()) and private.is_group_member(group_id));

-- ---------------------------------------------------------------------------
-- Novo usuário liberado entra no grupo padrão
-- ---------------------------------------------------------------------------

create or replace function private.join_default_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.group_members (group_id, user_id)
  select g.id, new.id
  from public.study_groups g
  where g.is_default
  on conflict do nothing;
  return new;
end;
$$;

revoke all on function private.join_default_group() from public, anon, authenticated;

create trigger join_default_group
  after insert on auth.users
  for each row execute function private.join_default_group();

-- ---------------------------------------------------------------------------
-- Grupo inicial e quem já tinha conta liberada antes desta migration
-- ---------------------------------------------------------------------------

insert into public.study_groups (name, is_default) values ('Borges e Emilly', true);

insert into public.group_members (group_id, user_id)
select g.id, u.id
from public.study_groups g
cross join auth.users u
where g.is_default
  and private.is_email_allowed(u.email)
on conflict do nothing;

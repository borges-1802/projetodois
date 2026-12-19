-- UC03 (#27, #28): semestres e matérias.
--
-- D10: os dois veem os semestres e as matérias um do outro (leitura pelo grupo); só o dono cria, edita e arquiva.
-- Fora da ocultação (D14), mas protegidos por RLS: quem não é do grupo, saiu dele ou está bloqueado não lê.
-- Dono bloqueado some para o outro, como em can_view (nada é apagado).
-- D3: não se apaga o que tem histórico, só se arquiva (`archived_at`). Por isso ninguém tem DELETE pelo app.

-- ---------------------------------------------------------------------------
-- Quem pode ler dado de grupo que não passa pela ocultação (semestres, matérias e as próximas tabelas desse tipo):
-- o próprio dono; ou alguém do mesmo grupo, desde que o dono não esteja bloqueado. Sempre exige sessão liberada.
-- ---------------------------------------------------------------------------

create or replace function private.can_read_shared(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_owner is not null
    and auth.uid() is not null
    and private.is_allowed()
    and (
      p_owner = auth.uid()
      or (private.shares_group(p_owner) and private.is_user_allowed(p_owner))
    ),
    false
  );
$$;

revoke all on function private.can_read_shared(uuid) from public, anon;
grant execute on function private.can_read_shared(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Semestres
-- user_id vem da sessão (default auth.uid()) e nunca é enviado pelo cliente: a coluna não tem permissão de
-- INSERT nem de UPDATE.
-- ---------------------------------------------------------------------------

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) <= 60 and btrim(name) <> '' and name !~ '[[:cntrl:]]'),
  starts_on date not null,
  ends_on date not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint semesters_dates_check check (
    ends_on >= starts_on
    and starts_on >= date '2000-01-01'
    and ends_on <= date '2100-12-31'
  ),
  -- permite que matérias apontem para (semestre, dono) e garantam que os dois são da mesma pessoa
  constraint semesters_id_user_key unique (id, user_id)
);

create index semesters_user_id_idx on public.semesters (user_id, starts_on desc);

create trigger semesters_set_updated_at
  before update on public.semesters
  for each row execute function private.set_updated_at();

alter table public.semesters enable row level security;

revoke all on public.semesters from public, anon, authenticated, service_role;
grant select on public.semesters to authenticated;
grant insert (name, starts_on, ends_on) on public.semesters to authenticated;
grant update (name, starts_on, ends_on, archived_at) on public.semesters to authenticated;
grant select, insert, update, delete on public.semesters to service_role;

create policy "read own and group semesters"
  on public.semesters for select
  to authenticated
  using ((select private.is_allowed()) and private.can_read_shared(user_id));

create policy "create own semesters"
  on public.semesters for insert
  to authenticated
  with check ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "update own semesters"
  on public.semesters for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Matérias
-- A chave composta (semester_id, user_id) garante no banco que a matéria é do mesmo dono do semestre:
-- ninguém cria matéria em semestre alheio, mesmo vendo esse semestre.
-- Cor: hexadecimal minúsculo (#rrggbb). Meta: minutos por semana, de 0 a 7 dias inteiros; nulo = sem meta.
-- ---------------------------------------------------------------------------

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  semester_id uuid not null,
  name text not null check (char_length(name) <= 80 and btrim(name) <> '' and name !~ '[[:cntrl:]]'),
  color text not null default '#cbd5e1' check (color ~ '^#[0-9a-f]{6}$'),
  weekly_goal_minutes integer check (weekly_goal_minutes between 0 and 10080),
  teacher text check (teacher is null or (char_length(teacher) <= 80 and btrim(teacher) <> '' and teacher !~ '[[:cntrl:]]')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- no action (e não restrict): apagar um semestre que ainda tem matérias falha, mas apagar o usuário (que leva
  -- semestres e matérias juntos, na mesma instrução) funciona.
  constraint subjects_semester_owner_fkey
    foreign key (semester_id, user_id) references public.semesters (id, user_id) on delete no action,
  -- permite que sessões, planos etc. apontem para (matéria, dono) nas próximas fases
  constraint subjects_id_user_key unique (id, user_id)
);

create index subjects_user_semester_idx on public.subjects (user_id, semester_id);

create trigger subjects_set_updated_at
  before update on public.subjects
  for each row execute function private.set_updated_at();

alter table public.subjects enable row level security;

revoke all on public.subjects from public, anon, authenticated, service_role;
grant select on public.subjects to authenticated;
grant insert (semester_id, name, color, weekly_goal_minutes, teacher) on public.subjects to authenticated;
grant update (semester_id, name, color, weekly_goal_minutes, teacher, archived_at) on public.subjects to authenticated;
grant select, insert, update, delete on public.subjects to service_role;

create policy "read own and group subjects"
  on public.subjects for select
  to authenticated
  using ((select private.is_allowed()) and private.can_read_shared(user_id));

create policy "create own subjects"
  on public.subjects for insert
  to authenticated
  with check ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "update own subjects"
  on public.subjects for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

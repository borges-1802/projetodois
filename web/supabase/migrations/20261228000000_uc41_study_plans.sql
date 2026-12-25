-- UC41 (fase 2): planos de estudo. Plano -> blocos -> sub-blocos.
--
-- Acesso:
--   - o dono lê tudo; por enquanto só altera o plano (título, notas, compartilhar, ocultar, arquivar) e o estado de
--     blocos e sub-blocos. Editar o resto entra com a edição de planos;
--   - ninguém insere direto pela API: a criação passa pela função de importação, que confere dono, matéria e limites
--     num lugar só (como o cronômetro faz com as sessões);
--   - o outro do grupo vê o PROGRESSO por matéria e bloco (plan_progress()), e o CONTEÚDO só se o dono compartilhar
--     (share_content). Nos dois casos vale a categoria 'plan_progress' de can_view e o is_hidden do plano, e plano
--     de matéria ou semestre arquivado não aparece;
--   - nada se apaga pelo app: arquiva (archived_at).
--
-- Estados (blocos e sub-blocos): pending, studying, done. Bloco com sub-blocos tem o estado calculado; bloco sem
-- sub-blocos é marcado pela pessoa. Sub-bloco opcional não trava o bloco nem entra no progresso (só conta quando o
-- bloco não tem nenhum obrigatório).
--
-- Datas (started_at, done_at): só o banco grava, e só quando o estado muda no app. O que já chega como studying ou
-- done (importação) fica sem data: nunca se inventa quando foi estudado.
--
-- Todo texto é texto puro (inclusive fórmulas em LaTeX, que a tela desenha).

-- Texto de várias linhas: aceita quebra de linha e tabulação; recusa outros controles e inversão de direção.
create function private.is_plain_text(p_value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_value !~ '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]';
$$;

revoke all on function private.is_plain_text(text) from public, anon, authenticated;
grant execute on function private.is_plain_text(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabelas
-- user_id não tem permissão de escrita. As chaves compostas garantem que plano, bloco e
-- sub-bloco são sempre do mesmo dono (e o plano, de uma matéria dele).
-- ---------------------------------------------------------------------------

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid not null,
  title text not null check (char_length(title) <= 200 and private.is_plain_name(title)),
  notes text check (char_length(notes) <= 20000 and private.is_plain_text(notes)),
  share_content boolean not null default false,
  is_hidden boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_plans_subject_owner_fkey
    foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete no action,
  constraint study_plans_id_user_key unique (id, user_id)
);

create index study_plans_user_subject_idx on public.study_plans (user_id, subject_id);

create table public.study_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null,
  position integer not null check (position between 1 and 1000),
  code text check (char_length(code) <= 20 and private.is_plain_name(code)),
  title text not null check (char_length(title) <= 200 and private.is_plain_name(title)),
  -- agrupa blocos dentro do plano (ex.: P1, P2)
  section text check (char_length(section) <= 60 and private.is_plain_name(section)),
  priority text check (priority in ('max', 'high', 'normal')),
  estimated_minutes integer check (estimated_minutes between 1 and 10000),
  materials text check (char_length(materials) <= 2000 and private.is_plain_text(materials)),
  notes text check (char_length(notes) <= 2000 and private.is_plain_text(notes)),
  -- falso: bloco de apoio (ex.: caderno de demonstrações), fora da conta do progresso
  counts_progress boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'studying', 'done')),
  started_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- data só existe no estado que a justifica; nunca é obrigatória
  constraint study_blocks_dates_check
    check ((status <> 'pending' or started_at is null) and (status = 'done' or done_at is null)),
  constraint study_blocks_plan_owner_fkey
    foreign key (plan_id, user_id) references public.study_plans (id, user_id) on delete cascade,
  constraint study_blocks_id_user_key unique (id, user_id)
);

create index study_blocks_plan_idx on public.study_blocks (plan_id, position);

create table public.study_subblocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  block_id uuid not null,
  position integer not null check (position between 1 and 1000),
  code text check (char_length(code) <= 20 and private.is_plain_name(code)),
  title text not null check (char_length(title) <= 200 and private.is_plain_name(title)),
  details text check (char_length(details) <= 2000 and private.is_plain_text(details)),
  priority text check (priority in ('max', 'high', 'normal')),
  optional boolean not null default false,
  estimated_minutes integer check (estimated_minutes between 1 and 10000),
  status text not null default 'pending' check (status in ('pending', 'studying', 'done')),
  started_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_subblocks_dates_check
    check ((status <> 'pending' or started_at is null) and (status = 'done' or done_at is null)),
  constraint study_subblocks_block_owner_fkey
    foreign key (block_id, user_id) references public.study_blocks (id, user_id) on delete cascade,
  -- para as sessões de estudo apontarem para (sub-bloco, dono) depois
  constraint study_subblocks_id_user_key unique (id, user_id)
);

create index study_subblocks_block_idx on public.study_subblocks (block_id, position);

-- ---------------------------------------------------------------------------
-- Estado e datas
-- Gatilhos do mesmo momento disparam em ordem alfabética: primeiro as datas pela mudança de estado, depois o
-- cálculo do bloco, que vale por cima quando há sub-blocos.
-- ---------------------------------------------------------------------------

-- Regra única dos opcionais: só contam quando o bloco não tem nenhum sub-bloco obrigatório.
create function private.block_subblocks(p_block_id uuid)
returns table (status text, started_at timestamptz, done_at timestamptz, counted boolean)
language sql
stable
set search_path = ''
as $$
  select s.status, s.started_at, s.done_at, not s.optional or bool_and(s.optional) over ()
    from public.study_subblocks s
   where s.block_id = p_block_id;
$$;

revoke all on function private.block_subblocks(uuid) from public, anon, authenticated;
grant execute on function private.block_subblocks(uuid) to authenticated, service_role;

create function private.set_study_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- o que nasce estudado veio de fora do app: não há data a registrar
    new.started_at := null;
    new.done_at := null;
  elsif new.status = old.status then
    new.started_at := old.started_at;
    new.done_at := old.done_at;
  else
    -- quem já tinha começado mantém a data de início, mesmo que desconhecida
    new.started_at := case
      when new.status = 'pending' then null
      when old.status = 'pending' then now()
      else old.started_at
    end;
    new.done_at := case when new.status = 'done' then now() end;
  end if;
  return new;
end;
$$;

create function private.set_block_state()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_subs record;
begin
  select count(*) as total,
         bool_and(c.status = 'done') filter (where c.counted) as all_done,
         bool_or(c.status <> 'pending') as any_started,
         bool_or(c.status <> 'pending' and c.started_at is null) as unknown_start,
         min(c.started_at) as first_start,
         max(c.done_at) filter (where c.counted) as last_done
    into v_subs
    from private.block_subblocks(new.id) c;

  if v_subs.total > 0 then
    new.status := case when v_subs.all_done then 'done' when v_subs.any_started then 'studying' else 'pending' end;
    new.started_at := case when new.status <> 'pending' and not v_subs.unknown_start then v_subs.first_start end;
    new.done_at := case when new.status = 'done' then v_subs.last_done end;
  end if;
  return new;
end;
$$;

-- Mudou um sub-bloco: "toca" o bloco para o estado dele ser recalculado. Roda com as permissões de quem alterou.
-- Não há gatilho de exclusão porque ninguém apaga sub-bloco pelo app; quando a edição permitir, entra junto.
create function private.refresh_block_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.study_blocks set status = status where id = new.block_id;
  return null;
end;
$$;

revoke all on function private.set_study_dates(), private.set_block_state(), private.refresh_block_status()
  from public, anon, authenticated;

create trigger study_blocks_1_dates
  before insert or update on public.study_blocks
  for each row execute function private.set_study_dates();

create trigger study_blocks_2_state
  before insert or update of status on public.study_blocks
  for each row execute function private.set_block_state();

create trigger study_subblocks_dates
  before insert or update on public.study_subblocks
  for each row execute function private.set_study_dates();

create trigger study_subblocks_refresh_block
  after insert or update of status, optional on public.study_subblocks
  for each row execute function private.refresh_block_status();

create trigger study_plans_set_updated_at
  before update on public.study_plans
  for each row execute function private.set_updated_at();

create trigger study_blocks_set_updated_at
  before update on public.study_blocks
  for each row execute function private.set_updated_at();

create trigger study_subblocks_set_updated_at
  before update on public.study_subblocks
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Permissões e RLS
-- ---------------------------------------------------------------------------

-- A matéria e o semestre dela estão ativos? Roda com o RLS de quem pergunta: matéria que a pessoa não lê dá falso.
create function private.is_subject_active(p_subject_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
      from public.subjects s
      join public.semesters m on m.id = s.semester_id
     where s.id = p_subject_id and s.archived_at is null and m.archived_at is null
  );
$$;

revoke all on function private.is_subject_active(uuid) from public, anon, authenticated;
grant execute on function private.is_subject_active(uuid) to authenticated, service_role;

alter table public.study_plans enable row level security;
alter table public.study_blocks enable row level security;
alter table public.study_subblocks enable row level security;

revoke all on public.study_plans, public.study_blocks, public.study_subblocks
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.study_plans, public.study_blocks, public.study_subblocks
  to service_role;

grant select on public.study_plans, public.study_blocks, public.study_subblocks to authenticated;

grant update (title, notes, share_content, is_hidden, archived_at) on public.study_plans to authenticated;
grant update (status) on public.study_blocks to authenticated;
grant update (status) on public.study_subblocks to authenticated;

create policy "read study plans"
  on public.study_plans for select
  to authenticated
  using (
    (select private.is_allowed())
    and (
      user_id = (select auth.uid())
      or (
        share_content
        and archived_at is null
        and private.can_view(user_id, 'plan_progress', is_hidden)
        and private.is_subject_active(subject_id)
      )
    )
  );

create policy "update own study plans"
  on public.study_plans for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Blocos e sub-blocos herdam a visibilidade: a subconsulta passa pelo RLS de quem pergunta, então só enxerga o
-- plano (ou o bloco) que essa pessoa já pode ler.
create policy "read study blocks"
  on public.study_blocks for select
  to authenticated
  using (
    (select private.is_allowed())
    and (
      user_id = (select auth.uid())
      or exists (select 1 from public.study_plans p where p.id = study_blocks.plan_id)
    )
  );

create policy "update own study blocks"
  on public.study_blocks for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "read study subblocks"
  on public.study_subblocks for select
  to authenticated
  using (
    (select private.is_allowed())
    and (
      user_id = (select auth.uid())
      or exists (select 1 from public.study_blocks b where b.id = study_subblocks.block_id)
    )
  );

create policy "update own study subblocks"
  on public.study_subblocks for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Progresso por matéria e bloco
-- O que o outro vê sem o conteúdo compartilhado: o título do plano, o de cada bloco e quantos sub-blocos estão
-- concluídos. Bloco sem sub-blocos conta como 1. Ficam de fora sub-blocos opcionais, blocos de apoio e planos
-- arquivados ou de matéria (ou semestre) arquivada.
-- ---------------------------------------------------------------------------

create function private.plan_progress()
returns table (
  user_id uuid, subject_id uuid, plan_id uuid, plan_title text,
  block_id uuid, block_position integer, block_title text, section text, status text,
  done integer, studying integer, total integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if auth.uid() is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select p.user_id, p.subject_id, p.id, p.title,
           b.id, b.position, b.title, b.section, b.status,
           case when count(s.status) = 0 then (b.status = 'done')::integer
                else (count(*) filter (where s.status = 'done'))::integer end,
           case when count(s.status) = 0 then (b.status = 'studying')::integer
                else (count(*) filter (where s.status = 'studying'))::integer end,
           greatest(count(s.status), 1)::integer
      from public.study_plans p
      join public.study_blocks b on b.plan_id = p.id
      left join lateral (select c.status from private.block_subblocks(b.id) c where c.counted) s on true
     where p.archived_at is null
       and b.counts_progress
       and private.can_view(p.user_id, 'plan_progress', p.is_hidden)
       and private.is_subject_active(p.subject_id)
     group by p.id, b.id
     order by p.user_id, p.created_at, p.id, b.position, b.id;
end;
$$;

create function public.plan_progress()
returns table (
  user_id uuid, subject_id uuid, plan_id uuid, plan_title text,
  block_id uuid, block_position integer, block_title text, section text, status text,
  done integer, studying integer, total integer
)
language sql stable security invoker set search_path = ''
as $$ select * from private.plan_progress() $$;

revoke all on function private.plan_progress(), public.plan_progress() from public, anon, authenticated, service_role;
grant execute on function private.plan_progress(), public.plan_progress() to authenticated;

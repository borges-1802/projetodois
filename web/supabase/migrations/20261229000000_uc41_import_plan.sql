-- UC41 e UC42 (#134, #138): importar um plano de uma vez só e desfazer enquanto ninguém mexeu nele.
--
-- import_study_plan() é o único caminho para criar um plano, e confere tudo aqui, também para quem chama a API sem
-- passar pela tela: dono, matéria ativa, formato, tamanho e limites. Os textos são conferidos pelas próprias tabelas.
-- private.* (security definer) faz o trabalho e public.* (security invoker) é a fachada, como no cronômetro.

-- Uma linha por prévia confirmada. Serve para a mesma prévia não virar dois planos (toque duplo, nova tentativa sem
-- saber se a primeira gravou) e para contar as importações do dia, inclusive as desfeitas.
create table private.plan_imports (
  user_id uuid not null references auth.users (id) on delete cascade,
  import_key uuid not null,
  plan_id uuid references public.study_plans (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, import_key)
);

create index plan_imports_plan_idx on private.plan_imports (plan_id);

alter table private.plan_imports enable row level security;
-- Sem políticas: só as funções abaixo leem e gravam.
revoke all on private.plan_imports from public, anon, authenticated, service_role;

-- O objeto só tem os campos esperados, cada um do tipo esperado? Campo desconhecido (como user_id) dá falso.
create function private.has_only_fields(p_value jsonb, p_fields jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_value) = 'object' then not exists (
    select 1 from jsonb_each(p_value) f where jsonb_typeof(f.value) is distinct from (p_fields ->> f.key)
  ) else false end;
$$;

revoke all on function private.has_only_fields(jsonb, jsonb) from public, anon, authenticated;

-- status: 'ok' (com plan_id), 'subject_unavailable', 'daily_limit', 'plan_limit' ou 'undone' (prévia já desfeita).
-- Formato inválido é erro: a tela confere antes, então só chega aqui quem chamou a API por fora.
create function private.import_study_plan(p_import_key uuid, p_subject_id uuid, p_plan text, p_keep_progress boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_plan jsonb;
  v_plan_id uuid;
  v_block jsonb;
  v_block_id uuid;
  v_position bigint;
  v_items integer := 0;
  v_now timestamptz;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_import_key is null or p_subject_id is null or p_plan is null or p_keep_progress is null then
    raise exception 'missing argument' using errcode = '22023';
  end if;
  if octet_length(p_plan) > 262144 then
    raise exception 'plan too large' using errcode = '22023';
  end if;

  -- uma importação por vez por pessoa: duas confirmações simultâneas não passam juntas
  perform pg_advisory_xact_lock(hashtextextended('plan-import:' || v_me::text, 0));
  v_now := clock_timestamp();

  select i.plan_id into v_plan_id from private.plan_imports i where i.user_id = v_me and i.import_key = p_import_key;
  if found then
    return case when v_plan_id is null then jsonb_build_object('status', 'undone')
                else jsonb_build_object('status', 'ok', 'plan_id', v_plan_id) end;
  end if;

  if not exists (
    select 1 from public.subjects s
      join public.semesters m on m.id = s.semester_id
     where s.id = p_subject_id and s.user_id = v_me and s.archived_at is null and m.archived_at is null
  ) then
    return jsonb_build_object('status', 'subject_unavailable');
  end if;
  if (
    select count(*) from private.plan_imports i
     where i.user_id = v_me
       and i.created_at >= date_trunc('day', v_now at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
  ) >= 20 then
    return jsonb_build_object('status', 'daily_limit');
  end if;
  if (select count(*) from public.study_plans p where p.user_id = v_me) >= 100 then
    return jsonb_build_object('status', 'plan_limit');
  end if;

  v_plan := p_plan::jsonb;
  if not private.has_only_fields(v_plan, '{"title": "string", "notes": "string", "blocks": "array"}')
     or coalesce(jsonb_array_length(v_plan -> 'blocks'), 0) not between 1 and 50 then
    raise exception 'invalid plan' using errcode = '22023';
  end if;

  insert into public.study_plans (user_id, subject_id, title, notes)
  values (v_me, p_subject_id, v_plan ->> 'title', v_plan ->> 'notes')
  returning id into v_plan_id;

  for v_block, v_position in select b.value, b.ordinality from jsonb_array_elements(v_plan -> 'blocks') with ordinality b loop
    if not private.has_only_fields(v_block, '{"code": "string", "title": "string", "section": "string", "priority": "string",
         "estimated_minutes": "number", "materials": "string", "notes": "string", "counts_progress": "boolean",
         "status": "string", "subblocks": "array"}') then
      raise exception 'invalid block' using errcode = '22023';
    end if;
    v_items := v_items + coalesce(jsonb_array_length(v_block -> 'subblocks'), 0);
    if v_items > 500 then
      raise exception 'too many subblocks' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_block -> 'subblocks') s
       where not private.has_only_fields(s.value, '{"code": "string", "title": "string", "details": "string",
               "priority": "string", "optional": "boolean", "estimated_minutes": "number", "status": "string"}')
    ) then
      raise exception 'invalid subblock' using errcode = '22023';
    end if;

    insert into public.study_blocks
      (user_id, plan_id, position, code, title, section, priority, estimated_minutes, materials, notes, counts_progress, status)
    values
      (v_me, v_plan_id, v_position, v_block ->> 'code', v_block ->> 'title', v_block ->> 'section', v_block ->> 'priority',
       (v_block ->> 'estimated_minutes')::integer, v_block ->> 'materials', v_block ->> 'notes',
       coalesce((v_block ->> 'counts_progress')::boolean, true),
       case when p_keep_progress then coalesce(v_block ->> 'status', 'pending') else 'pending' end)
    returning id into v_block_id;

    insert into public.study_subblocks
      (user_id, block_id, position, code, title, details, priority, optional, estimated_minutes, status)
    select v_me, v_block_id, s.ordinality, s.value ->> 'code', s.value ->> 'title', s.value ->> 'details', s.value ->> 'priority',
           coalesce((s.value ->> 'optional')::boolean, false), (s.value ->> 'estimated_minutes')::integer,
           case when p_keep_progress then coalesce(s.value ->> 'status', 'pending') else 'pending' end
      from jsonb_array_elements(v_block -> 'subblocks') with ordinality s;
  end loop;

  insert into private.plan_imports (user_id, import_key, plan_id, created_at) values (v_me, p_import_key, v_plan_id, v_now);
  return jsonb_build_object('status', 'ok', 'plan_id', v_plan_id);
end;
$$;

-- Apaga o plano só se nenhum item mudou desde a importação: logo depois de importar, updated_at é igual a created_at em
-- todos. Marcar e voltar atrás também conta como mudança. Retorno: 'ok', 'has_progress' ou 'unavailable'.
create function private.undo_plan_import(p_plan_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform 1 from public.study_plans where id = p_plan_id and user_id = v_me for update;
  if not found then
    return 'unavailable';
  end if;
  -- trava antes de conferir, na ordem em que uma marcação trava (sub-bloco e depois bloco): a marcação que chegou antes
  -- é vista, e a que chegou depois espera e não encontra mais o item
  perform 1 from public.study_subblocks s
    join public.study_blocks b on b.id = s.block_id
   where b.plan_id = p_plan_id order by s.id for update of s;
  perform 1 from public.study_blocks where plan_id = p_plan_id order by id for update;

  if exists (select 1 from public.study_blocks where plan_id = p_plan_id and updated_at <> created_at)
     or exists (
       select 1 from public.study_subblocks s
         join public.study_blocks b on b.id = s.block_id
        where b.plan_id = p_plan_id and s.updated_at <> s.created_at
     ) then
    return 'has_progress';
  end if;

  delete from public.study_plans where id = p_plan_id;
  return 'ok';
end;
$$;

create function public.import_study_plan(p_import_key uuid, p_subject_id uuid, p_plan text, p_keep_progress boolean)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.import_study_plan(p_import_key, p_subject_id, p_plan, p_keep_progress) $$;

create function public.undo_plan_import(p_plan_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.undo_plan_import(p_plan_id) $$;

revoke all on function
  private.import_study_plan(uuid, uuid, text, boolean), public.import_study_plan(uuid, uuid, text, boolean),
  private.undo_plan_import(uuid), public.undo_plan_import(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  private.import_study_plan(uuid, uuid, text, boolean), public.import_study_plan(uuid, uuid, text, boolean),
  private.undo_plan_import(uuid), public.undo_plan_import(uuid)
  to authenticated;

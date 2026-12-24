-- UC04 (#35): iniciar, pausar, retomar e parar o cronômetro.
--
-- A tabela não deixa o app inserir nem escrever nas colunas de tempo (#33). A escrita passa só por aqui:
-- private.* (security definer) faz o trabalho e public.* (security invoker) é a fachada que a API enxerga,
-- porque a auditoria de RLS proíbe security definer executável em public.
--
-- Como as funções são definer, o RLS não vale dentro delas: cada uma confere is_allowed() e o dono.
--
-- Retorno (texto): 'ok', ou o motivo de nada ter mudado:
--   'already_open'        já existe uma sessão aberta (só no início)
--   'subject_unavailable' matéria de outra pessoa, inexistente, arquivada ou em semestre arquivado
--   'stale'               a sessão não é da pessoa ou não está mais no estado esperado (aba desatualizada)
--
-- O relógio é sempre o do banco, lido uma vez por operação e só depois de travar a linha: assim o horário
-- nunca fica antes do que outra operação acabou de gravar.

create function private.start_study_session(p_subject_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- trava a matéria e o semestre para ninguém arquivar no meio do caminho
  perform 1
    from public.subjects s
    join public.semesters m on m.id = s.semester_id
   where s.id = p_subject_id
     and s.user_id = v_me
     and s.archived_at is null
     and m.archived_at is null
     for share;
  if not found then
    return 'subject_unavailable';
  end if;

  v_now := clock_timestamp();
  begin
    insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at)
    values (v_me, p_subject_id, v_now, v_now);
  exception when unique_violation then
    -- o índice study_sessions_one_open_idx decide, inclusive entre dois inícios simultâneos
    return 'already_open';
  end;
  return 'ok';
end;
$$;

create function private.pause_study_session(p_session_id uuid)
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

  perform 1 from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is null and paused_at is null
     for update;
  if not found then
    return 'stale';
  end if;

  update public.study_sessions set paused_at = clock_timestamp() where id = p_session_id;
  return 'ok';
end;
$$;

create function private.resume_study_session(p_session_id uuid)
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

  perform 1 from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is null and paused_at is not null
     for update;
  if not found then
    return 'stale';
  end if;

  update public.study_sessions
     set active_ms = active_ms + floor(extract(epoch from (paused_at - last_resumed_at)) * 1000)::bigint,
         last_resumed_at = clock_timestamp(),
         paused_at = null
   where id = p_session_id;
  return 'ok';
end;
$$;

-- Parar rodando encerra agora; parar pausada encerra no horário da pausa. O ajuste do fim entra na #36.
create function private.stop_study_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_paused_at timestamptz;
  v_end timestamptz;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select paused_at into v_paused_at from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is null
     for update;
  if not found then
    return 'stale';
  end if;

  v_end := coalesce(v_paused_at, clock_timestamp());
  update public.study_sessions
     set active_ms = active_ms + floor(extract(epoch from (v_end - last_resumed_at)) * 1000)::bigint,
         ended_at = v_end,
         paused_at = null
   where id = p_session_id;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Fachadas expostas pela API
-- ---------------------------------------------------------------------------

create function public.start_study_session(p_subject_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.start_study_session(p_subject_id) $$;

create function public.pause_study_session(p_session_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.pause_study_session(p_session_id) $$;

create function public.resume_study_session(p_session_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.resume_study_session(p_session_id) $$;

create function public.stop_study_session(p_session_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.stop_study_session(p_session_id) $$;

-- Horário do banco, para a tela calcular o tempo decorrido com a mesma referência dos registros.
create function public.study_clock()
returns timestamptz language sql volatile security invoker set search_path = ''
as $$ select clock_timestamp() $$;

revoke all on function
  private.start_study_session(uuid),
  private.pause_study_session(uuid),
  private.resume_study_session(uuid),
  private.stop_study_session(uuid),
  public.start_study_session(uuid),
  public.pause_study_session(uuid),
  public.resume_study_session(uuid),
  public.stop_study_session(uuid),
  public.study_clock()
from public, anon, authenticated, service_role;

grant execute on function
  private.start_study_session(uuid),
  private.pause_study_session(uuid),
  private.resume_study_session(uuid),
  private.stop_study_session(uuid),
  public.start_study_session(uuid),
  public.pause_study_session(uuid),
  public.resume_study_session(uuid),
  public.stop_study_session(uuid),
  public.study_clock()
to authenticated;

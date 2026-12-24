-- UC24 (#40): editar, arquivar e restaurar sessões encerradas. Nada é apagado (D3).
--
-- O app continua sem escrever nas colunas de tempo: só estas funções (private definer + public invoker).
-- Sessão aberta não passa por aqui; ela é controlada pelas funções do cronômetro.
--
-- Editar: matéria, início, fim e minutos de pausa. Parâmetro nulo mantém o valor gravado, para a precisão dos
-- segundos não se perder quando a pessoa não mexe no campo. Tempo estudado = fim - início - pausa.
--
-- Retornos: 'ok' ou o motivo de nada ter mudado:
--   'stale'               não é da pessoa, está aberta ou não está no estado esperado
--   'subject_unavailable' troca para matéria de outra pessoa, inexistente ou arquivada
--   'invalid_time'        fim antes do início, no futuro, ou mais de 24 h
--   'invalid_pause'       pausa negativa ou que não deixa tempo estudado
--   'overlap'             o horário cruza outra sessão da pessoa

alter table public.study_sessions add column archived_at timestamptz;

-- O outro deixa de ver o que foi arquivado. O dono continua vendo tudo (para restaurar).
drop policy "read study sessions" on public.study_sessions;

create policy "read study sessions"
  on public.study_sessions for select
  to authenticated
  using (
    (select private.is_allowed())
    and (
      user_id = (select auth.uid())
      or (ended_at is not null and archived_at is null and private.can_view(user_id, 'hours', is_hidden))
    )
  );

-- Há outra sessão da pessoa (não arquivada) cruzando este intervalo? A aberta vale até o infinito.
create function private.study_session_overlaps(p_user uuid, p_except uuid, p_start timestamptz, p_end timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.study_sessions s
     where s.user_id = p_user
       and s.id <> p_except
       and s.archived_at is null
       and s.started_at < p_end
       and coalesce(s.ended_at, 'infinity'::timestamptz) > p_start
  );
$$;

revoke all on function private.study_session_overlaps(uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

create function private.edit_study_session(
  p_session_id uuid,
  p_subject_id uuid,
  p_start timestamptz default null,
  p_end timestamptz default null,
  p_pause_minutes integer default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_old public.study_sessions%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_duration_ms bigint;
  v_pause_ms bigint;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- uma edição de cada vez por pessoa, para duas abas não criarem sobreposição juntas
  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 0));

  select * into v_old from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is not null and archived_at is null
     for update;
  if not found then
    return 'stale';
  end if;

  -- manter a matéria atual vale mesmo que ela tenha sido arquivada; trocar exige matéria própria e ativa
  if p_subject_id is distinct from v_old.subject_id then
    perform 1
      from public.subjects s
      join public.semesters m on m.id = s.semester_id
     where s.id = p_subject_id and s.user_id = v_me and s.archived_at is null and m.archived_at is null
       for share;
    if not found then
      return 'subject_unavailable';
    end if;
  end if;

  if p_start is null and p_end is null and p_pause_minutes is null then
    if p_subject_id is distinct from v_old.subject_id then
      update public.study_sessions set subject_id = p_subject_id, edited_at = clock_timestamp() where id = p_session_id;
    end if;
    return 'ok';
  end if;

  v_start := coalesce(p_start, v_old.started_at);
  v_end := coalesce(p_end, v_old.ended_at);
  if not (isfinite(v_start) and isfinite(v_end)) or v_end <= v_start or v_end > clock_timestamp()
     or v_end - v_start > interval '24 hours' then
    return 'invalid_time';
  end if;

  v_duration_ms := floor(extract(epoch from (v_end - v_start)) * 1000)::bigint;
  v_pause_ms := coalesce(
    p_pause_minutes::bigint * 60000,
    floor(extract(epoch from (v_old.ended_at - v_old.started_at)) * 1000)::bigint - v_old.active_ms
  );
  if v_pause_ms < 0 or v_pause_ms >= v_duration_ms then
    return 'invalid_pause';
  end if;

  if private.study_session_overlaps(v_me, p_session_id, v_start, v_end) then
    return 'overlap';
  end if;

  update public.study_sessions
     set subject_id = p_subject_id,
         started_at = v_start,
         last_resumed_at = v_start,
         ended_at = v_end,
         active_ms = v_duration_ms - v_pause_ms,
         edited_at = clock_timestamp()
   where id = p_session_id;
  return 'ok';
end;
$$;

create function private.archive_study_session(p_session_id uuid, p_archived boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_old public.study_sessions%rowtype;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 0));

  select * into v_old from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is not null
     for update;
  if not found or p_archived is null or p_archived = (v_old.archived_at is not null) then
    return 'stale';
  end if;

  -- restaurar não pode devolver um horário que já foi ocupado por outra sessão
  if not p_archived and private.study_session_overlaps(v_me, p_session_id, v_old.started_at, v_old.ended_at) then
    return 'overlap';
  end if;

  update public.study_sessions
     set archived_at = case when p_archived then clock_timestamp() end
   where id = p_session_id;
  return 'ok';
end;
$$;

create function public.edit_study_session(
  p_session_id uuid,
  p_subject_id uuid,
  p_start timestamptz default null,
  p_end timestamptz default null,
  p_pause_minutes integer default null
)
returns text language sql security invoker set search_path = ''
as $$ select private.edit_study_session(p_session_id, p_subject_id, p_start, p_end, p_pause_minutes) $$;

create function public.archive_study_session(p_session_id uuid, p_archived boolean)
returns text language sql security invoker set search_path = ''
as $$ select private.archive_study_session(p_session_id, p_archived) $$;

revoke all on function
  private.edit_study_session(uuid, uuid, timestamptz, timestamptz, integer),
  private.archive_study_session(uuid, boolean),
  public.edit_study_session(uuid, uuid, timestamptz, timestamptz, integer),
  public.archive_study_session(uuid, boolean)
from public, anon, authenticated, service_role;

grant execute on function
  private.edit_study_session(uuid, uuid, timestamptz, timestamptz, integer),
  private.archive_study_session(uuid, boolean),
  public.edit_study_session(uuid, uuid, timestamptz, timestamptz, integer),
  public.archive_study_session(uuid, boolean)
to authenticated;

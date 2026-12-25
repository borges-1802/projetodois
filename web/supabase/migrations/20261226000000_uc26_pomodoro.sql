-- UC26 (#38, #39): pomodoro. Preferências no perfil e blocos de foco na sessão.
--
-- O fim do bloco é decidido pelo banco: pausar, encerrar e o status do outro nunca contam além dele, mesmo que o
-- aparelho tenha ficado com a tela apagada. Não há agendador: a linha só é escrita na próxima ação da pessoa.
--
-- Como cada bloco completo soma exatamente focus_ms, active_ms % focus_ms é o quanto já foi feito do bloco atual.

alter table public.profiles
  add column pomodoro_focus_min smallint not null default 25,
  add column pomodoro_break_min smallint not null default 5,
  add constraint profiles_pomodoro_focus_check check (pomodoro_focus_min between 1 and 120),
  add constraint profiles_pomodoro_break_check check (pomodoro_break_min between 1 and 60);

grant update (pomodoro_focus_min, pomodoro_break_min) on public.profiles to authenticated;

-- nulos = cronômetro livre. Copiados do perfil no início: mudar a preferência não altera a sessão aberta.
alter table public.study_sessions
  add column focus_ms bigint,
  add column break_ms bigint,
  add constraint study_sessions_pomodoro_check check (
    (focus_ms is null and break_ms is null)
    or (focus_ms is not null and break_ms is not null
        and focus_ms between 60000 and 7200000 and break_ms between 60000 and 3600000)
  );

-- Fim do bloco de foco atual; nulo no cronômetro livre (least() ignora nulo).
create function private.focus_end(p_last_resumed_at timestamptz, p_active_ms bigint, p_focus_ms bigint)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select p_last_resumed_at + (p_focus_ms - p_active_ms % p_focus_ms) * interval '1 millisecond'
$$;

revoke all on function private.focus_end(timestamptz, bigint, bigint) from public, anon, authenticated, service_role;

drop function public.start_study_session(uuid);
drop function private.start_study_session(uuid);

create function private.start_study_session(p_subject_id uuid, p_pomodoro boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz;
  v_focus_ms bigint;
  v_break_ms bigint;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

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

  if p_pomodoro then
    select pomodoro_focus_min * 60000, pomodoro_break_min * 60000 into v_focus_ms, v_break_ms
      from public.profiles where user_id = v_me;
  end if;

  v_now := clock_timestamp();
  begin
    insert into public.study_sessions (user_id, subject_id, started_at, last_resumed_at, focus_ms, break_ms)
    values (v_me, p_subject_id, v_now, v_now, v_focus_ms, v_break_ms);
  exception when unique_violation then
    return 'already_open';
  end;
  return 'ok';
end;
$$;

create function public.start_study_session(p_subject_id uuid, p_pomodoro boolean default false)
returns text language sql security invoker set search_path = ''
as $$ select private.start_study_session(p_subject_id, p_pomodoro) $$;

revoke all on function private.start_study_session(uuid, boolean), public.start_study_session(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.start_study_session(uuid, boolean), public.start_study_session(uuid, boolean)
  to authenticated;

create or replace function private.pause_study_session(p_session_id uuid)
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

  update public.study_sessions
     set paused_at = least(clock_timestamp(), private.focus_end(last_resumed_at, active_ms, focus_ms))
   where id = p_session_id;
  return 'ok';
end;
$$;

create or replace function private.stop_study_session(p_session_id uuid, p_end timestamptz default null, p_confirmed boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_started_at timestamptz;
  v_last_resumed_at timestamptz;
  v_paused_at timestamptz;
  v_focus_end timestamptz;
  v_now timestamptz;
  v_end timestamptz;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select started_at, last_resumed_at, paused_at, private.focus_end(last_resumed_at, active_ms, focus_ms)
    into v_started_at, v_last_resumed_at, v_paused_at, v_focus_end
    from public.study_sessions
   where id = p_session_id and user_id = v_me and ended_at is null
     for update;
  if not found then
    return 'stale';
  end if;

  v_now := clock_timestamp();

  if p_end is not null then
    if v_paused_at is not null then
      return 'end_not_allowed';
    end if;
    if not (p_end between v_last_resumed_at and v_now) then
      return 'invalid_end';
    end if;
    v_end := least(p_end, v_focus_end);
  else
    if v_now - v_started_at > interval '12 hours' and p_confirmed is distinct from true then
      return 'confirm_required';
    end if;
    v_end := coalesce(v_paused_at, least(v_now, v_focus_end));
  end if;

  update public.study_sessions
     set active_ms = active_ms + floor(extract(epoch from (v_end - last_resumed_at)) * 1000)::bigint,
         ended_at = v_end,
         paused_at = null,
         edited_at = case when p_end is null then edited_at else v_now end
   where id = p_session_id;
  return 'ok';
end;
$$;

-- Igual à da UC05, com o fim do bloco: depois dele o status é "em pausa" e o tempo não anda.
create or replace function private.together_status()
returns table (user_id uuid, state text, subject_name text, active_ms bigint)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select v.user_id,
           v.state,
           case when v.state in ('studying', 'paused') then v.subject_name end,
           case when v.state in ('studying', 'paused') and private.can_view(v.user_id, 'hours', v.hidden)
                then v.active_ms end
      from (
        select p.user_id,
               case
                 when not private.can_view(p.user_id, 'status', coalesce(s.is_hidden, false)) then 'unavailable'
                 when s.id is null then 'offline'
                 when s.paused_at is not null
                      or clock_timestamp() >= private.focus_end(s.last_resumed_at, s.active_ms, s.focus_ms) then 'paused'
                 else 'studying'
               end as state,
               m.name as subject_name,
               coalesce(s.is_hidden, false) as hidden,
               s.active_ms
                 + floor(extract(epoch from (
                     coalesce(s.paused_at, least(clock_timestamp(), private.focus_end(s.last_resumed_at, s.active_ms, s.focus_ms)))
                     - s.last_resumed_at)) * 1000)::bigint
                 as active_ms
          from public.profiles p
          left join public.study_sessions s on s.user_id = p.user_id and s.ended_at is null
          left join public.subjects m on m.id = s.subject_id
         where p.user_id = v_me or private.shares_group(p.user_id)
      ) v;
end;
$$;

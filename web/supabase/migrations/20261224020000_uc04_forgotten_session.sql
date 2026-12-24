-- UC04 (#36): sessão esquecida. Encerrar passa a aceitar o horário em que a pessoa parou de verdade e a
-- exigir confirmação quando a sessão começou há mais de 12 horas.
--
-- p_end      : fim informado. Só encurta: precisa estar entre last_resumed_at e agora, e só vale com a
--              sessão rodando (pausada já termina em paused_at). Marca edited_at.
-- p_confirmed: passadas 12 h desde o início, encerrar sem informar o fim exige p_confirmed verdadeiro.
--
-- Retornos novos: 'invalid_end', 'end_not_allowed' e 'confirm_required'. A regra fica no banco para não
-- depender da tela.

drop function public.stop_study_session(uuid);
drop function private.stop_study_session(uuid);

create function private.stop_study_session(p_session_id uuid, p_end timestamptz default null, p_confirmed boolean default false)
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
  v_now timestamptz;
  v_end timestamptz;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select started_at, last_resumed_at, paused_at
    into v_started_at, v_last_resumed_at, v_paused_at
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
    -- "not (... between ...)" também recusa infinity e -infinity
    if not (p_end between v_last_resumed_at and v_now) then
      return 'invalid_end';
    end if;
    v_end := p_end;
  else
    if v_now - v_started_at > interval '12 hours' and p_confirmed is distinct from true then
      return 'confirm_required';
    end if;
    v_end := coalesce(v_paused_at, v_now);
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

create function public.stop_study_session(p_session_id uuid, p_end timestamptz default null, p_confirmed boolean default false)
returns text language sql security invoker set search_path = ''
as $$ select private.stop_study_session(p_session_id, p_end, p_confirmed) $$;

revoke all on function
  private.stop_study_session(uuid, timestamptz, boolean),
  public.stop_study_session(uuid, timestamptz, boolean)
from public, anon, authenticated, service_role;

grant execute on function
  private.stop_study_session(uuid, timestamptz, boolean),
  public.stop_study_session(uuid, timestamptz, boolean)
to authenticated;

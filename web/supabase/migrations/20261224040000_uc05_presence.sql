-- UC05 (#43 a #47): status do outro na aba Juntos.
--
-- O status não é gravado: é calculado da sessão aberta na hora da leitura, então não tem como ficar defasado.
-- Quem decide o que sai é can_view. Sessão aberta continua invisível ao outro na tabela study_sessions.
--
-- O Realtime leva só um sinal sem conteúdo (status_signals: quem e quando). Ao receber, a tela consulta de novo
-- com together_status(). Assim nada ocultável passa pelo canal, e ocultar vale já na consulta seguinte.

-- ---------------------------------------------------------------------------
-- Leitura do status
--   'unavailable'  status oculto, sessão oculta, bloqueado ou qualquer outra causa (sempre o mesmo valor)
--   'offline'      sem sessão aberta
--   'studying' / 'paused'
-- active_ms só vem quando as horas também podem ser vistas.
-- ---------------------------------------------------------------------------

create function private.together_status()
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
                 when s.paused_at is not null then 'paused'
                 else 'studying'
               end as state,
               m.name as subject_name,
               coalesce(s.is_hidden, false) as hidden,
               s.active_ms
                 + floor(extract(epoch from (coalesce(s.paused_at, clock_timestamp()) - s.last_resumed_at)) * 1000)::bigint
                 as active_ms
          from public.profiles p
          left join public.study_sessions s on s.user_id = p.user_id and s.ended_at is null
          left join public.subjects m on m.id = s.subject_id
         where p.user_id = v_me or private.shares_group(p.user_id)
      ) v;
end;
$$;

create function public.together_status()
returns table (user_id uuid, state text, subject_name text, active_ms bigint)
language sql security invoker set search_path = ''
as $$ select * from private.together_status() $$;

revoke all on function private.together_status(), public.together_status() from public, anon, authenticated, service_role;
grant execute on function private.together_status(), public.together_status() to authenticated;

-- ---------------------------------------------------------------------------
-- Sinal de mudança
-- ---------------------------------------------------------------------------

create table public.status_signals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  changed_at timestamptz not null default now()
);

alter table public.status_signals enable row level security;

revoke all on public.status_signals from public, anon, authenticated, service_role;
grant select on public.status_signals to authenticated;
grant select, insert, update, delete on public.status_signals to service_role;

create policy "read status signals"
  on public.status_signals for select
  to authenticated
  using ((select private.is_allowed()) and private.can_read_shared(user_id));

create function private.bump_status_signal(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.status_signals (user_id, changed_at) values (p_user, clock_timestamp())
  on conflict (user_id) do update set changed_at = excluded.changed_at;
$$;

revoke all on function private.bump_status_signal(uuid) from public, anon, authenticated, service_role;

-- Só avisa do que o outro poderia ver: nada com o status oculto nem de sessão oculta,
-- para o próprio sinal não revelar que a pessoa está mexendo no cronômetro.
create function private.signal_session_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- edição do histórico não muda o status
    if old.ended_at is not null then
      return null;
    end if;
    if old.is_hidden and new.is_hidden then
      return null;
    end if;
  elsif new.ended_at is not null or new.is_hidden then
    return null;
  end if;

  if exists (select 1 from public.privacy_settings s where s.user_id = new.user_id and not s.hide_status) then
    perform private.bump_status_signal(new.user_id);
  end if;
  return null;
end;
$$;

create function private.signal_privacy_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.hide_status is distinct from new.hide_status or old.hide_hours is distinct from new.hide_hours then
    perform private.bump_status_signal(new.user_id);
  end if;
  return null;
end;
$$;

revoke all on function private.signal_session_change(), private.signal_privacy_change()
  from public, anon, authenticated, service_role;

create trigger signal_session_change
  after insert or update on public.study_sessions
  for each row execute function private.signal_session_change();

create trigger signal_privacy_change
  after update on public.privacy_settings
  for each row execute function private.signal_privacy_change();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.status_signals;
  end if;
end;
$$;

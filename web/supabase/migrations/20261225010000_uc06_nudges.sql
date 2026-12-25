-- UC06 (#54, #55): toques com limite no banco e silêncio por período.
--
-- O app não insere em nudges: send_nudge() é o único caminho, e é lá que valem o grupo, o bloqueio e o limite
-- (1 por minuto e 20 por dia, no dia de São Paulo). private.* (security definer) faz o trabalho e public.*
-- (security invoker) é a fachada que a API enxerga, como no cronômetro.
--
-- Silêncio: só quem silenciou lê. send_nudge() não consulta essa tabela, então a resposta é a mesma com ou sem
-- silêncio; quem consulta antes de mandar o push é o servidor, com a chave de serviço.

create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  check (from_user <> to_user)
);

create index nudges_from_idx on public.nudges (from_user, created_at);
create index nudges_to_idx on public.nudges (to_user);

alter table public.nudges enable row level security;

revoke all on public.nudges from public, anon, authenticated, service_role;
grant select on public.nudges to authenticated;
grant select, insert, update, delete on public.nudges to service_role;

create policy "read own nudges"
  on public.nudges for select
  to authenticated
  using ((select private.is_allowed()) and (select auth.uid()) in (from_user, to_user));

create table public.nudge_mutes (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  muted_until timestamptz not null -- 'infinity' = até a pessoa desligar
);

alter table public.nudge_mutes enable row level security;

revoke all on public.nudge_mutes from public, anon, authenticated, service_role;
grant select, delete on public.nudge_mutes to authenticated;
grant insert (user_id, muted_until), update (user_id, muted_until) on public.nudge_mutes to authenticated;
grant select, insert, update, delete on public.nudge_mutes to service_role;

create policy "read own nudge mute"
  on public.nudge_mutes for select
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "add own nudge mute"
  on public.nudge_mutes for insert
  to authenticated
  with check ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "change own nudge mute"
  on public.nudge_mutes for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "remove own nudge mute"
  on public.nudge_mutes for delete
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

-- Retorno: 'ok', 'too_soon', 'daily_limit' ou 'unavailable' (a si, fora do grupo, bloqueado ou inexistente).
create function private.send_nudge(p_to uuid)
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
  if p_to is null or p_to = v_me or not private.shares_group(p_to) or not private.is_user_allowed(p_to) then
    return 'unavailable';
  end if;

  -- um envio por vez por pessoa: dois toques simultâneos não passam juntos pelo limite
  perform pg_advisory_xact_lock(hashtextextended('nudge:' || v_me::text, 0));
  v_now := clock_timestamp();

  if (
    select count(*) from public.nudges
    where from_user = v_me
      and created_at >= date_trunc('day', v_now at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
  ) >= 20 then
    return 'daily_limit';
  end if;
  if exists (select 1 from public.nudges where from_user = v_me and created_at > v_now - interval '1 minute') then
    return 'too_soon';
  end if;

  insert into public.nudges (from_user, to_user, created_at) values (v_me, p_to, v_now);
  return 'ok';
end;
$$;

create function public.send_nudge(p_to uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.send_nudge(p_to) $$;

revoke all on function private.send_nudge(uuid), public.send_nudge(uuid) from public, anon, authenticated, service_role;
grant execute on function private.send_nudge(uuid), public.send_nudge(uuid) to authenticated;

-- UC01 (#9): recusar e-mail fora da lista no momento em que o usuário é criado.
-- Duas camadas: o hook do Supabase Auth (mensagem clara) e um trigger no banco (vale mesmo sem o hook).

-- O Supabase Auth roda como supabase_auth_admin: precisa enxergar o schema para chamar o hook.
grant usage on schema private to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Camada 1: Auth Hook "Before User Created"
-- Ligar no painel: Authentication > Hooks > Before User Created > private.before_user_created
-- ---------------------------------------------------------------------------

create or replace function private.before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_email_allowed(event -> 'user' ->> 'email') then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Este e-mail não tem acesso à plataforma.'
    )
  );
end;
$$;

-- Só o Supabase Auth chama o hook. Ninguém pela API.
revoke all on function private.before_user_created(jsonb) from public, anon, authenticated;
grant execute on function private.before_user_created(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Camada 2: trigger em auth.users
-- Vale para qualquer caminho de criação: hook desligado, painel, API administrativa.
-- ---------------------------------------------------------------------------

create or replace function private.guard_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- E-mail vazio (login por telefone, anônimo) também é recusado: is_email_allowed(null) = false.
  if not private.is_email_allowed(new.email) then
    raise exception 'email_not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_new_user() from public, anon, authenticated;

create trigger guard_new_user
  before insert on auth.users
  for each row execute function private.guard_new_user();

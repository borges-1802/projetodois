-- UC01 (#8): lista de e-mails permitidos e funções de conferência.
-- Só e-mails desta lista podem usar a plataforma. A lista é administrada pelo painel do Supabase.

create extension if not exists citext with schema extensions;

-- Schema privado: não é exposto pela API REST do Supabase.
create schema if not exists private;
revoke all on schema private from public;
-- O usuário logado precisa enxergar o schema para as funções de conferência rodarem.
-- As tabelas daqui continuam fechadas: usage não dá acesso a nenhuma delas.
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Lista de e-mails permitidos
-- ---------------------------------------------------------------------------

create table private.allowed_emails (
  email extensions.citext primary key,  -- citext: Ana@x.com e ana@x.com são o mesmo e-mail
  note text,
  blocked_at timestamptz,               -- preenchido = acesso bloqueado sem apagar o histórico
  created_at timestamptz not null default now()
);

alter table private.allowed_emails enable row level security;
-- Sem políticas: nenhum cliente lê nem altera. Só o dono (postgres) e funções security definer.
revoke all on private.allowed_emails from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funções de conferência
-- ---------------------------------------------------------------------------

-- O e-mail está na lista e não está bloqueado?
create or replace function private.is_email_allowed(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.allowed_emails a
    -- Com search_path vazio, um "=" simples cairia na comparação de texto (diferencia maiúsculas).
    -- operator(extensions.=) força a comparação do citext.
    where a.email operator(extensions.=) p_email::extensions.citext
      and a.blocked_at is null
  );
$$;

revoke all on function private.is_email_allowed(text) from public, anon, authenticated;

-- O usuário da sessão atual está liberado? Usado nas políticas de todas as tabelas.
-- Assim, bloquear um e-mail corta o acesso na hora, mesmo com sessão aberta.
create or replace function private.is_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.is_email_allowed(u.email) from auth.users u where u.id = auth.uid()),
    false
  );
$$;

revoke all on function private.is_allowed() from public, anon;
grant execute on function private.is_allowed() to authenticated;

-- Exposta para o app conferir no servidor logo depois do login.
create or replace function public.am_i_allowed()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.is_allowed();
$$;

revoke all on function public.am_i_allowed() from public, anon;
grant execute on function public.am_i_allowed() to authenticated;

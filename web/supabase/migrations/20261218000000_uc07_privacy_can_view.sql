-- UC07 (#23, #24): preferências de privacidade e a função can_view (ocultação por item, D14).
--
-- Duas camadas, juntas:
--   1. categoria: cada pessoa liga ou desliga a categoria inteira (esta tabela);
--   2. item: registros com dono e conteúdo próprio (sessão, registro do dia, erro, material) terão `is_hidden`
--      na própria tabela, criada nas fases seguintes. Esta migration NÃO cria nenhuma delas.
--
-- Regra para as políticas das tabelas futuras: passar para can_view o `is_hidden` do próprio registro protegido
-- (a coluna da linha que a política avalia), nunca um valor vindo do cliente.
--
--   using (
--     (select private.is_allowed())
--     and (select private.can_view(user_id, 'hours', is_hidden))
--   )
--
-- Fora da ocultação: semestres e matérias (D10). Eles continuam protegidos por RLS e por grupo, só não têm interruptor.
-- Status usa só a categoria (é por pessoa, não por item).

-- ---------------------------------------------------------------------------
-- Tabela
-- Uma linha por pessoa, criada junto com o perfil e com tudo visível para o grupo.
-- ---------------------------------------------------------------------------

create table public.privacy_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hide_status boolean not null default false,
  hide_hours boolean not null default false,
  hide_performance boolean not null default false,
  hide_mistakes boolean not null default false,
  -- plano e progresso já entram aqui para a Fase 4 não precisar mudar as políticas
  hide_plan_progress boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger privacy_settings_set_updated_at
  before update on public.privacy_settings
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Permissões e RLS
-- Cada pessoa lê e altera só a própria linha. O outro NÃO lê as preferências: saber que algo está
-- oculto já seria revelar a escolha. Quem decide pelo outro é can_view (security definer).
-- A linha nasce pelo gatilho: ninguém cria nem apaga pelo app, e só as cinco colunas hide_* são editáveis.
-- ---------------------------------------------------------------------------

alter table public.privacy_settings enable row level security;

revoke all on public.privacy_settings from public, anon, authenticated;
grant select on public.privacy_settings to authenticated;
grant update (hide_status, hide_hours, hide_performance, hide_mistakes, hide_plan_progress)
  on public.privacy_settings to authenticated;

-- service_role: sem truncate (mesma regra das outras tabelas)
revoke all on public.privacy_settings from service_role;
grant select, insert, update, delete on public.privacy_settings to service_role;

create policy "read own privacy settings"
  on public.privacy_settings for select
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "update own privacy settings"
  on public.privacy_settings for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Toda pessoa com perfil tem preferências (tudo visível, como a #23 pede)
-- ---------------------------------------------------------------------------

create or replace function private.create_privacy_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.privacy_settings (user_id) values (new.user_id) on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.create_privacy_settings() from public, anon, authenticated;

create trigger create_privacy_settings
  after insert on public.profiles
  for each row execute function private.create_privacy_settings();

-- Quem já tinha perfil antes desta migration ganha as preferências também.
insert into public.privacy_settings (user_id)
select user_id from public.profiles
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- A pessoa p_user está liberada (não bloqueada)? Como is_allowed(), mas para outra pessoa.
-- Só can_view usa: ninguém chama pelo app, para não virar consulta de quem está bloqueado.
-- ---------------------------------------------------------------------------

create or replace function private.is_user_allowed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.is_email_allowed(u.email) from auth.users u where u.id = p_user),
    false
  );
$$;

revoke all on function private.is_user_allowed(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- can_view(owner, category, item_hidden)
-- A pessoa logada pode ver o dado de p_owner nesta categoria?
--
-- Ordem das verificações (a ordem importa: nada abre exceção para o dono antes de validar quem pergunta):
--   1. há sessão, a pessoa está liberada (não bloqueada) e a categoria é uma das cinco conhecidas;
--   2. o dono sempre vê o que é dele (ocultar vale só em relação ao outro);
--   3. o outro precisa estar no mesmo grupo, o dono não pode estar bloqueado (o que ele gravou some para o
--      outro enquanto durar o bloqueio, sem apagar nada), o item não pode estar oculto e a categoria não pode
--      estar oculta.
--
-- Falha fechada: tudo o que for nulo, desconhecido ou ausente nega.
--   - p_category nula ou fora da lista: nega, inclusive para o dono;
--   - p_item_hidden nulo: nega para o outro (só `false` libera); o dono não depende dele;
--   - dono sem linha em privacy_settings: nega para o outro (a ausência de configuração nunca libera).
--
-- A ocultação é retroativa: vale na hora da leitura, para o que já foi gravado. Ela não recolhe o que já foi
-- exportado ou copiado antes de ser ocultado.
-- ---------------------------------------------------------------------------

create or replace function private.can_view(
  p_owner uuid,
  p_category text,
  p_item_hidden boolean default false
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_category_hidden boolean;
begin
  if v_me is null then
    return false;
  end if;
  if not private.is_allowed() then
    return false;
  end if;
  if p_owner is null
     or p_category is null
     or p_category <> all (array['status', 'hours', 'performance', 'mistakes', 'plan_progress']) then
    return false;
  end if;

  if p_owner = v_me then
    return true;
  end if;

  if p_item_hidden is distinct from false then
    return false;
  end if;
  if not private.shares_group(p_owner) then
    return false;
  end if;
  if not private.is_user_allowed(p_owner) then
    return false;
  end if;

  select case p_category
           when 'status' then s.hide_status
           when 'hours' then s.hide_hours
           when 'performance' then s.hide_performance
           when 'mistakes' then s.hide_mistakes
           when 'plan_progress' then s.hide_plan_progress
         end
    into v_category_hidden
    from public.privacy_settings s
   where s.user_id = p_owner;

  -- sem linha, v_category_hidden fica nulo e a comparação abaixo nega
  return v_category_hidden is not distinct from false;
end;
$$;

revoke all on function private.can_view(uuid, text, boolean) from public, anon;
grant execute on function private.can_view(uuid, text, boolean) to authenticated;

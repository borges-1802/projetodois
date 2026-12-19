-- UC04 (#33): sessões de estudo (cronômetro). Só a tabela, as regras de integridade e o acesso mínimo.
--
-- O tempo vem de timestamps gravados pelo servidor, nunca de contagem em tela. As funções que iniciam,
-- pausam, retomam e encerram entram na #35; a leitura pelo outro (can_view, 'hours') entra na #34.
-- Por isso, aqui, `authenticated` só lê as próprias sessões e só altera `is_hidden`: não há INSERT nem
-- escrita nas colunas de tempo pelo app.
--
-- Modelo (estados derivados, sem coluna de estado):
--   rodando   : ended_at nulo e paused_at nulo
--   pausada   : ended_at nulo e paused_at preenchido
--   encerrada : ended_at preenchido (paused_at nulo)
--
--   started_at       início da sessão
--   last_resumed_at  início do intervalo ativo atual (igual a started_at no começo)
--   active_ms        tempo ativo dos intervalos JÁ FECHADOS (antes de last_resumed_at)
--   tempo ativo      = active_ms + (coalesce(ended_at, paused_at, agora) - last_resumed_at)
--                      (encerrada: active_ms já é o total)
-- Não existe "total de pausas": o ajuste retroativo do fim só mexe no último intervalo ativo.
--
-- Transições (feitas pelas funções da #35; active_ms NUNCA inclui o intervalo atual):
--   pausar : paused_at = agora
--   retomar: active_ms += paused_at - last_resumed_at; last_resumed_at = agora; paused_at = nulo
--   parar  : rodando -> ended_at = fim;       active_ms += fim - last_resumed_at
--            pausada -> ended_at = paused_at; active_ms += paused_at - last_resumed_at; paused_at = nulo
-- Assim, aberta: active_ms <= last_resumed_at - started_at; encerrada: active_ms (o total) <= ended_at - started_at.
--
-- D3: não se apaga o que tem histórico. Nenhum papel do app tem DELETE.

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid not null,
  started_at timestamptz not null default now(),
  last_resumed_at timestamptz not null default now(),
  active_ms bigint not null default 0,
  paused_at timestamptz,
  ended_at timestamptz,
  source text not null default 'timer',
  edited_at timestamptz,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- a matéria é sempre do mesmo dono da sessão (chave composta com subjects)
  constraint study_sessions_subject_owner_fkey
    foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete no action,

  constraint study_sessions_source_check check (source = 'timer'),
  constraint study_sessions_active_ms_check check (active_ms >= 0),
  constraint study_sessions_resumed_after_start_check check (last_resumed_at >= started_at),
  constraint study_sessions_paused_after_resume_check check (paused_at is null or paused_at >= last_resumed_at),
  constraint study_sessions_end_after_resume_check check (ended_at is null or ended_at >= last_resumed_at),
  -- encerrada não fica pausada: encerrar uma sessão pausada limpa paused_at
  constraint study_sessions_ended_not_paused_check check (ended_at is null or paused_at is null),
  -- o tempo ativo fechado cabe no tempo decorrido: até last_resumed_at (aberta) ou até o fim (encerrada)
  constraint study_sessions_active_fits_check check (
    active_ms <= extract(epoch from (coalesce(ended_at, last_resumed_at) - started_at)) * 1000
  )
);

-- Uma sessão aberta por pessoa. É a proteção definitiva contra dois inícios simultâneos (duas abas,
-- dois aparelhos): o banco decide, e a função de iniciar (#35) só traduz o erro.
create unique index study_sessions_one_open_idx
  on public.study_sessions (user_id)
  where ended_at is null;

create index study_sessions_user_started_idx
  on public.study_sessions (user_id, started_at desc);

create index study_sessions_subject_idx
  on public.study_sessions (subject_id);

create trigger study_sessions_set_updated_at
  before update on public.study_sessions
  for each row execute function private.set_updated_at();

alter table public.study_sessions enable row level security;

revoke all on public.study_sessions from public, anon, authenticated, service_role;
grant select on public.study_sessions to authenticated;
grant update (is_hidden) on public.study_sessions to authenticated;
grant select, insert, update, delete on public.study_sessions to service_role;

-- Por enquanto só o dono lê. A #34 troca esta política pela leitura com can_view (horas).
create policy "read own study sessions"
  on public.study_sessions for select
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "update own study sessions"
  on public.study_sessions for update
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

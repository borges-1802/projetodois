-- UC04 (#34): o outro do grupo vê as horas de estudo, respeitando a ocultação (D14).
--
-- Substitui a política "read own study sessions" (#33). Quem lê:
--   - o dono: todas as próprias sessões, abertas ou encerradas, ocultas ou não;
--   - o outro: só sessões ENCERRADAS e só se can_view liberar a categoria 'hours' e o item (is_hidden).
--     Sessão aberta não aparece para o outro: seria mostrar status, que tem regra própria (UC05).
--
-- Grupo, bloqueio do dono e preferências ficam dentro de can_view; não repetir aqui.
-- A escrita não muda: a política de update continua restrita ao dono.
--
-- Atenção para quem consultar pelo app: a leitura agora devolve também sessões do outro. Telas com as
-- próprias sessões precisam filtrar por user_id.

drop policy "read own study sessions" on public.study_sessions;

create policy "read study sessions"
  on public.study_sessions for select
  to authenticated
  using (
    (select private.is_allowed())
    and (
      user_id = (select auth.uid())
      or (ended_at is not null and private.can_view(user_id, 'hours', is_hidden))
    )
  );

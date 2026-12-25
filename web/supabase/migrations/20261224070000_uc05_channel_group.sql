-- UC05 (#46): para entrar no canal do status é preciso também participar de um grupo (ajuste de 12/12).
-- Quem saiu (left_at preenchido) não entra, mesmo com o e-mail ainda liberado.

alter policy "join status signals channel"
  on realtime.messages
  using (
    (select private.is_allowed())
    and (select realtime.topic()) = 'status-signals'
    and extension = 'broadcast'
    and exists (
      select 1
      from public.group_members m
      where m.user_id = (select auth.uid())
        and m.left_at is null
    )
  );

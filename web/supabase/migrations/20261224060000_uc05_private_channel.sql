-- UC05 (#46): o canal "status-signals" passa a ser privado.
--
-- Num canal privado, o Realtime só deixa entrar quem tem leitura em realtime.messages para o assunto.
-- Não há política de escrita: ninguém publica mensagens no canal. O que a tela recebe são as mudanças de
-- status_signals (Postgres Changes), que continuam filtradas pelo RLS da própria tabela.
--
-- O RLS de realtime.messages já vem ligado; a tabela não é nossa, então aqui só entra a política.

create policy "join status signals channel"
  on realtime.messages for select
  to authenticated
  using (
    (select private.is_allowed())
    and (select realtime.topic()) = 'status-signals'
    and extension = 'broadcast'
  );

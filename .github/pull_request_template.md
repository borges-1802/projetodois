## Links relacionados

<!--
Uma linha por item, com uma frase de contexto quando não for óbvio.
"Closes #N" fecha a issue no merge (uma palavra por issue). "Relacionado a #N" só cita.
-->

- Closes #
- Relacionado a #

## Objetivo

<!--
Conte o problema antes da solução: o que acontece hoje, a causa e quem sente.
Depois, o que este PR muda. Quem não acompanhou o trabalho precisa entender só com este texto.
-->

## Alterações detalhadas

<!--
Por arquivo ou componente: o que mudou e por quê, incluindo as escolhas que não são óbvias
e o que mudou em relação ao que a issue pedia. Apague o grupo que não se aplica.
-->

**Banco**

- `supabase/migrations/...`:

**Servidor**

-

**Front**

-

**Testes**

-

## Como testar?

<!-- Passo a passo, cada passo com o resultado esperado. Inclua como preparar o que for preciso. -->

-

**Já verificado:**

<!-- Só o que foi de fato rodado ou visto, com o resultado (testes, build, navegador, tamanhos de tela). -->

-

**Não testado:**

<!-- O que ficou sem conferir e por quê. Se nada, escreva "Nada". -->

-

## Artefatos

<!-- Prints das telas novas (celular), saída dos testes, tabelas de antes/depois. Se não houver, apague a seção. -->

## Checklist

- [ ] Tabela nova tem RLS e políticas na mesma migration
- [ ] Entrada validada no servidor
- [ ] Nenhuma chave secreta no cliente ou no Git
- [ ] Políticas incluem `(select private.is_allowed())`
- [ ] Teste de acesso negado e de e-mail bloqueado
- [ ] Views com `security_invoker`
- [ ] `lint`, `typecheck`, `test` e `build` passam

## Dependências

<!--
O que fazer antes e depois do merge: migration (nome e em quais bancos já foi aplicada),
variável de ambiente, configuração em painel, outro PR. Se nada, escreva "Nenhuma".
-->

## Outras considerações

<!--
O que ficou de fora, riscos conhecidos, ideias e melhorias para outros PRs, com a issue quando houver.
O repositório é público: nada de dados pessoais nem detalhes de falha de segurança ainda aberta.
-->

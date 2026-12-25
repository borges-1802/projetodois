# Como trabalhamos

Todo trabalho segue o mesmo caminho:

```
issue  →  branch  →  commits pequenos  →  pull request para develop  →  revisão  →  merge
```

## 1. Issue

Nada começa sem issue. Ela diz **o que** e **por quê**; o PR diz **como**.

- **Título:** descreve o problema ou o resultado em português claro, sem prefixo.
  Ex.: `Conta Google fora da lista consegue criar usuário`, `Cronômetro na aba Hoje`.
- **Corpo:** use um dos modelos (Nova issue → escolher modelo). Sempre com **Como validar**.
- **Labels:** uma de tipo (`bug`, `enhancement`, `segurança`, `decisão`, `documentation`) + uma de área (`banco`, `front`, `servidor`, `infra`, `teste`) + o caso de uso (`UC01`...).
- **Milestone:** a fase (`Fase 1: base`...).
- Issue grande vira **sub-issues** (botão "Create sub-issue").

## 2. Branch

Sai sempre da `develop` atualizada.

| Tipo | Quando |
| --- | --- |
| `feat/` | Funcionalidade nova |
| `fix/` | Correção de bug ou falha de segurança |
| `chore/` | Configuração, dependências, ferramentas |
| `docs/` | Só documentação |
| `refactor/` | Muda o código sem mudar o comportamento |
| `test/` | Só testes |

## 3. Commits

[Conventional Commits](https://www.conventionalcommits.org/pt-br/), em português, minúsculo, no imperativo ou descrevendo o efeito:

```
tipo: descrição curta
```

- **Tipos:** `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`.
- **Sem escopo.** O caso de uso e a issue ficam no PR (`Closes #N`), não no título do commit.
- Um commit = uma mudança que faz sentido sozinha. Vários commits por PR é normal.
- Exemplos:
  - `feat: cria as tabelas de perfil e grupo com RLS`
  - `fix: encerra a sessão de e-mail bloqueado sem loop`
  - `test: cobre a validação de fuso e foto do perfil`
  - `chore: configura vitest para testes de permissão`

Nunca commitar `.env.local`, chaves ou dumps do banco. Antes de commitar, confira com `git status`.

## 4. Pull request

- **Base:** `develop`. A `main` só recebe da `develop` quando uma versão vai para produção.
- **Título:** igual a um commit, sem escopo: `feat: login com Google e lista permitida`.
- **Corpo:** o modelo abre sozinho. Preencha todas as seções com detalhe:
  - **Links relacionados:** `Closes #12` fecha a issue no merge.
  - **Objetivo:** o problema, a causa e o que o PR muda.
  - **Alterações detalhadas:** por área (Banco, Servidor, Front, Testes), citando os arquivos e o porquê.
  - **Como testar?:** passos com o resultado esperado, o que foi **já verificado** e o que ficou **não testado**.
  - **Artefatos:** prints das telas novas e saída dos testes.
  - **Checklist** e **Dependências:** migrations, variáveis e ajustes em painel.
  - **Outras considerações:** o que ficou de fora, riscos e ideias para outros PRs.
- PR pequeno. Se passou de ~400 linhas (fora o lockfile), provavelmente são dois.

## 5. Revisão e merge

- Quem abriu não faz o merge sem revisão. Trabalhando sozinho, faça a revisão no dia seguinte, lendo a aba **Files changed** com o checklist abaixo.
- Comentário de revisão com prioridade: 🔴 bloqueia o merge, 🟡 deveria mudar, 🟢 sugestão.
- Para a `develop`: **Squash and merge** (um commit por PR) ou **Create a merge commit** quando os commits contam a história. Apague a branch depois.
- Da `develop` para a `main` (publicação): sempre **Create a merge commit**. Com *squash* as duas branches divergem. A `main` é a produção: aplique as migrations antes do merge.
- `develop` e `main` são protegidas: nada entra por push direto.

### Testes no dia a dia

`npm.cmd run test:changed` roda os testes ligados ao que mudou em relação à `develop`, mais a auditoria de RLS. Se o `package.json` ou a configuração do Vitest mudarem, roda todos. O Vitest não enxerga o SQL: ao alterar uma migration antiga, rode `npm.cmd test`.

### Checklist de revisão

- [ ] Toda tabela nova tem RLS e políticas na mesma migration
- [ ] Teste de permissão: o outro usuário não lê nem altera
- [ ] Entrada validada no servidor (Zod)
- [ ] Nenhuma chave secreta em código de cliente ou no Git
- [ ] `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test:changed` e `npm.cmd run build` passam (a CI roda todos os testes)
- [ ] Texto da interface em português, mobile first

## Labels

| Label | Uso |
| --- | --- |
| `bug` | Algo não funciona como deveria |
| `enhancement` | Funcionalidade nova ou melhoria |
| `segurança` | Falha ou endurecimento de segurança |
| `decisão` | Precisa de decisão antes de codar |
| `documentation` | Só documentação |
| `banco` · `servidor` · `front` · `infra` · `teste` | Área |
| `UC01` ... `UC40` | Caso de uso |

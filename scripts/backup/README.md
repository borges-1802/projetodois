# Backup e restauração do banco (#66)

Cópia dos dados do Supabase, **criptografada**, guardada **fora do Supabase**, com um roteiro para restaurar num projeto de teste. Roda na sua máquina e só **lê** o banco de origem.

## O que entra no backup

| Arquivo | Conteúdo |
| --- | --- |
| `plataforma-AAAAMMDD-HHMMSS-data.dump.age` | Dados de `public` e `private`, mais `auth.users` e `auth.identities` (quem tem conta e como entra) |
| `plataforma-AAAAMMDD-HHMMSS-schema.sql.age` | A estrutura de `public` e `private`, só para consulta |
| `plataforma-AAAAMMDD-HHMMSS.json` | Lista de tabelas, contagem de linhas e SHA-256 dos arquivos. **Sem dados pessoais** |

Ficam de fora de propósito: sessões e tokens de login (`auth.sessions`, `auth.refresh_tokens`) e a estrutura do próprio Supabase. A estrutura do app já está no Git (`web/supabase/migrations`).

**Arquivos da Storage** (fotos do perfil, bucket `avatars`): **ainda não entram no backup**. Depois de uma restauração, quem tinha foto própria precisa enviá-la de novo; até lá o app mostra a inicial.

## Uma vez só: preparar a máquina

1. **Cliente do PostgreSQL 17 ou mais novo** (o servidor é 17; o `pg_dump` não pode ser mais velho):

   ```powershell
   winget install PostgreSQL.PostgreSQL.17
   ```

   No instalador, marque **só "Command Line Tools"** (desmarque PostgreSQL Server, pgAdmin e Stack Builder). O instalador não coloca o programa no PATH; os scripts procuram em `C:\Program Files\PostgreSQL\17\bin` sozinhos.

2. **age** (criptografia):

   ```powershell
   winget install FiloSottile.age
   ```

3. **Gerar o par de chaves** e guardar a privada com cuidado:

   ```powershell
   age-keygen -o "$HOME\chave-backup-plataforma.txt"
   ```

   O comando mostra uma linha `Public key: age1...`. Essa é a chave **pública**: pode ir para o arquivo de configuração.
   O arquivo `chave-backup-plataforma.txt` tem a chave **privada**. **Sem ela, os backups não abrem, nunca.** Guarde uma cópia no gerenciador de senhas e outra fora do computador. Nunca no repositório, nunca no chat, nunca na mesma pasta dos backups.

4. **Certificado raiz do Supabase** (o mesmo `TEST_DATABASE_CA` dos testes): Supabase > Project Settings > Database > SSL Configuration > Download certificate. Guarde fora do repositório.

5. **Arquivo de configuração** `web/.env.backup.local` (já fica fora do Git por causa do `.env*`). Modelo em `web/.env.example`:

   ```
   BACKUP_DATABASE_URL=postgresql://postgres.<ref>:<senha-codificada>@<host>:5432/postgres
   BACKUP_DATABASE_CA=C:\caminho\prod-ca-2021.crt
   BACKUP_AGE_RECIPIENT=age1...
   ```

   Use a **connection string do "Session pooler"** (porta 5432), que funciona em rede só com IPv4. A "Transaction pooler" (porta 6543) não serve para dump. Se a senha tiver caracteres especiais (`@`, `:`, `/`, `#`), codifique-os (`@` vira `%40`).

## Fazer um backup

Primeiro um teste, que confere configuração, ferramentas, versão e conexão sem gravar nada:

```powershell
.\scripts\backup\backup-db.ps1 -DryRun
```

Depois o backup de verdade:

```powershell
.\scripts\backup\backup-db.ps1
```

Os arquivos vão para `$HOME\Backups\plataforma` (mude com `BACKUP_DIR`). Ficam as últimas 8 cópias (`BACKUP_KEEP`). Se der erro de execução de scripts, rode uma vez `powershell -ExecutionPolicy Bypass -File .\scripts\backup\backup-db.ps1`.

**Copie a pasta também para fora do computador** (disco externo ou nuvem pessoal). Os arquivos já estão criptografados, então isso é seguro. Backup que mora só no mesmo computador não protege de perder o computador.

### Agendar toda semana

Domingo às 20h (ajuste ao seu gosto). O computador precisa estar ligado nessa hora:

```powershell
# rode da raiz do repositório
$script = (Resolve-Path .\scripts\backup\backup-db.ps1).Path
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$gatilho = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 8pm
Register-ScheduledTask -TaskName 'Backup Plataforma' -Action $acao -Trigger $gatilho
```

Confira de vez em quando se a pasta tem um backup recente. Backup agendado que falha em silêncio é o pior caso.

## Restaurar no projeto de TESTE

Esta é a parte que prova que o backup serve. **Nunca** restaure no projeto de produção por este roteiro.

1. No projeto de **teste**, as migrations já precisam estar aplicadas (o backup guarda só os dados).
2. Acrescente em `web/.env.backup.local` (é a mesma conexão de teste dos testes, em formato "Session pooler"):

   ```
   RESTORE_DATABASE_URL=postgresql://postgres.<ref-do-teste>:<senha-codificada>@<host>:5432/postgres
   RESTORE_DATABASE_CA=C:\caminho\prod-ca-2021.crt
   ```

3. Confira sem alterar nada (o `-ConfirmHost` é o host de `RESTORE_DATABASE_URL`, digitado de novo):

   ```powershell
   .\scripts\backup\restore-db.ps1 -IdentityFile "$HOME\chave-backup-plataforma.txt" -ConfirmHost <host-do-teste> -Truncate -DryRun
   ```

4. Restaure. O `-Truncate` é necessário porque a migration cria o grupo padrão em todo projeto novo:

   ```powershell
   .\scripts\backup\restore-db.ps1 -IdentityFile "$HOME\chave-backup-plataforma.txt" -ConfirmHost <host-do-teste> -Truncate
   ```

5. O script confere o SHA-256 do arquivo antes de usar e, depois, compara a contagem de linhas de cada tabela com o manifesto. Se bater, termina com "Restauração conferida".
6. Por padrão ele **limpa os dados reais do projeto de teste em seguida** e recria o grupo padrão (o teste só deve ter dados fictícios). Use `-KeepData` só se precisar inspecionar, e apague depois.
7. Registre a data e o resultado em `docs/` (fora do Git). **A #66 só fecha depois deste passo.**

### Proteções do script de restauração

- Recusa se o destino for o mesmo banco de `BACKUP_DATABASE_URL`, inclusive quando é o mesmo projeto do Supabase por outro endereço (pooler `postgres.<ref>` x conexão direta `db.<ref>.supabase.co`).
- Exige `-ConfirmHost` igual ao servidor de destino.
- Recusa se o destino já tiver dados e você não passou `-Truncate`.
- Recusa se o destino não tiver todas as tabelas.
- Recusa um arquivo cujo SHA-256 não confere com o manifesto.
- Restaura numa transação só: se algo falhar, nada fica pela metade.
- Avisa se o destino tiver tabelas que não estão no backup: o `TRUNCATE ... CASCADE` pode esvaziá-las junto.
- Não usa nada do manifesto em SQL sem conferir o nome da tabela (o manifesto não é assinado).
- Os gatilhos de `auth.users` ficam desligados durante a carga (`session_replication_role = replica`), senão cada usuário restaurado ganharia um segundo perfil e um segundo registro de grupo.

## O que o script garante e o que não garante

- A senha do banco vai só em variáveis de ambiente do processo, não na linha de comando nem na saída. O arquivo `web/.env.backup.local` guarda a senha em texto: é o mesmo cuidado do `.env.local`.
- Variáveis do seu ambiente que desviariam a conexão (`PGSERVICE`, `PGHOSTADDR`, `PGOPTIONS` e parecidas) são ignoradas pelos scripts.
- Quando um comando falha, as linhas `DETAIL`/`CONTEXT` do PostgreSQL são omitidas da mensagem: elas repetem o conteúdo da linha com problema (um e-mail, por exemplo). Mesmo assim, **confira o erro antes de colar em issue, PR ou conversa**: a primeira linha também pode citar um valor.
- Se o número de linhas de alguma tabela mudar enquanto o backup roda, o script avisa e registra isso no manifesto; a restauração diz que a diferença pode vir daí.
- Um nome de tabela fora do padrão (letras minúsculas, números e `_`) faz o script parar, em vez de deixar a tabela de fora do backup.
- O texto puro do dump existe só numa pasta temporária, apagada ao fim.
- **Não substitui** o backup gerenciado do Supabase (plano pago, com restauração por ponto no tempo). É a opção de custo zero para o tamanho atual dos dados. Reavalie antes de haver dados reais de muitas pessoas.
- **Não protege** contra quem tem acesso às suas chaves. A chave privada do age e a senha do banco são suas.

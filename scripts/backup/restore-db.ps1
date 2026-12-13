<#
.SYNOPSIS
  Restaura um backup (#66) num projeto de TESTE e confere as contagens de linhas.

.DESCRIPTION
  Escreve no banco indicado por RESTORE_DATABASE_URL. Por segurança:
    - recusa se esse banco for o mesmo de BACKUP_DATABASE_URL (a origem);
    - exige -ConfirmHost com o nome do servidor de destino, digitado por você;
    - recusa se o destino já tiver dados (use -Truncate para esvaziar um projeto de TESTE antes);
    - confere o SHA-256 dos arquivos antes de usar e as contagens de linhas depois.
  O destino precisa ter a estrutura pronta (migrations aplicadas): o backup guarda só os dados.
  Os dados voltam como estavam: os gatilhos de auth.users ficam desligados durante a restauração
  (session_replication_role = replica), então perfil e grupo não são recriados em duplicidade.

.PARAMETER Backup
  Nome do conjunto, por exemplo plataforma-20261213-201500. Se omitido, usa o mais recente.
.PARAMETER IdentityFile
  Arquivo com a chave PRIVADA do age (gerada com age-keygen). Guardada fora do repositório.
.PARAMETER ConfirmHost
  Nome do servidor de destino (o host de RESTORE_DATABASE_URL), digitado de novo para confirmar.
#>
[CmdletBinding()]
param(
    [string]$Backup,
    [Parameter(Mandatory = $true)][string]$IdentityFile,
    [Parameter(Mandatory = $true)][string]$ConfirmHost,
    [switch]$Truncate,
    [switch]$KeepData,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Import-EnvFile (Join-Path $repoRoot 'web\.env.backup.local')

$workDir = $null
try {
    $restoreUrl = Get-Setting 'RESTORE_DATABASE_URL' -Required
    $ca = Get-Setting 'RESTORE_DATABASE_CA'
    $outDir = Get-Setting 'BACKUP_DIR' -Default (Join-Path $HOME 'Backups\plataforma')

    Use-PostgresClientIfFound
    Assert-Tool 'psql' 'Instale o cliente do PostgreSQL 17 ou mais novo (veja scripts/backup/README.md).'
    Assert-Tool 'pg_restore' 'Vem junto com o cliente do PostgreSQL.'
    Assert-Tool 'age' 'Instale com: winget install FiloSottile.age'
    if (-not (Test-Path -LiteralPath $IdentityFile)) { throw "A chave privada do age não foi encontrada em: $IdentityFile" }

    $target = ConvertFrom-DatabaseUrl $restoreUrl

    # ---- proteções contra restaurar no lugar errado --------------------------------------------
    $sourceUrl = Get-Setting 'BACKUP_DATABASE_URL'
    if ($sourceUrl) {
        $source = ConvertFrom-DatabaseUrl $sourceUrl
        if ($source.Host -eq $target.Host -and $source.Port -eq $target.Port -and $source.User -eq $target.User -and $source.Database -eq $target.Database) {
            throw 'RESTORE_DATABASE_URL aponta para o mesmo banco do backup (BACKUP_DATABASE_URL). A restauração é só para um projeto de TESTE. Nada foi feito.'
        }
        # O mesmo projeto do Supabase tem mais de um endereço (pooler x conexão direta): compara o identificador.
        if ($source.ProjectRef -and $target.ProjectRef -and $source.ProjectRef -eq $target.ProjectRef) {
            throw 'RESTORE_DATABASE_URL e BACKUP_DATABASE_URL são o mesmo projeto do Supabase (por endereços diferentes). A restauração é só para um projeto de TESTE. Nada foi feito.'
        }
    }
    if ($ConfirmHost -ne $target.Host) {
        throw "-ConfirmHost ('$ConfirmHost') não é o servidor de destino. Digite exatamente o host de RESTORE_DATABASE_URL para confirmar. Nada foi feito."
    }

    # ---- escolha e conferência do backup --------------------------------------------------------
    if (-not $Backup) {
        $latest = Get-ChildItem -LiteralPath $outDir -Filter 'plataforma-*.json' -ErrorAction Stop |
            Where-Object { $_.BaseName -match '^plataforma-\d{8}-\d{6}$' } | Sort-Object Name -Descending | Select-Object -First 1
        if (-not $latest) { throw "Nenhum backup encontrado em $outDir" }
        $Backup = $latest.BaseName
    }
    if ($Backup -notmatch '^plataforma-\d{8}-\d{6}$') { throw 'Nome de backup inválido (esperado plataforma-AAAAMMDD-HHMMSS).' }

    $manifestPath = Join-Path $outDir "$Backup.json"
    if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Manifesto não encontrado: $manifestPath" }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    $dataEnc = Join-Path $outDir $manifest.files.data.name
    if (-not (Test-Path -LiteralPath $dataEnc)) { throw "Arquivo de dados não encontrado: $dataEnc" }
    $hash = (Get-FileHash -LiteralPath $dataEnc -Algorithm SHA256).Hash
    if ($hash -ne $manifest.files.data.sha256) { throw 'O SHA-256 do arquivo de dados não confere com o manifesto: a cópia está corrompida. Nada foi feito.' }
    Write-Step "Backup $Backup conferido (SHA-256 ok)"

    # ---- destino --------------------------------------------------------------------------------
    Set-DbEnvironment -Conn $target -CaPath $ca
    Write-Step "Destino: $($target.Host) (banco $($target.Database))"

    $expected = @{}
    $manifest.row_counts.PSObject.Properties | ForEach-Object { $expected[$_.Name] = [int64]$_.Value }
    $tables = @($expected.Keys | Sort-Object)

    # O manifesto não é assinado: nada dele entra em SQL sem passar pelo filtro de nomes seguros.
    $unsafe = @($tables | Where-Object { -not (Test-SafeTableName $_) })
    if ($unsafe.Count -gt 0) { throw 'O manifesto tem nome de tabela fora do padrão. Não vou usá-lo. Nada foi feito.' }

    $existing = Get-BackupTables
    $absent = @($tables | Where-Object { $existing -notcontains $_ })
    if ($absent.Count -gt 0) {
        throw "O destino não tem as tabelas: $($absent -join ', '). Aplique as migrations no projeto de teste antes de restaurar."
    }
    # TRUNCATE ... CASCADE também esvazia tabelas que apontam para as listadas, mesmo as que não estão no backup.
    $notInBackup = @($existing | Where-Object { $tables -notcontains $_ })
    if ($notInBackup.Count -gt 0) {
        Write-Warning "O destino tem tabelas que não estão neste backup: $($notInBackup -join ', '). Com -Truncate (e na limpeza final) elas podem ser esvaziadas junto, por causa do CASCADE."
    }

    $before = Get-RowCounts $tables
    $filled = @($tables | Where-Object { $before[$_] -gt 0 })
    if ($filled.Count -gt 0 -and -not $Truncate) {
        throw "O destino já tem dados em: $($filled -join ', '). Use -Truncate para esvaziar o projeto de TESTE antes. Nada foi feito."
    }

    if ($DryRun) {
        Write-Step '-DryRun: tudo conferido. Nada foi alterado.'
        if ($filled.Count -gt 0) { Write-Host "    Com -Truncate, seriam esvaziadas: $($filled -join ', ')" }
        return
    }

    # ---- decifrar e restaurar -------------------------------------------------------------------
    $workDir = Join-Path ([IO.Path]::GetTempPath()) ("plataforma-restore-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $workDir | Out-Null
    $dumpFile = Join-Path $workDir 'data.dump'
    $sqlFile = Join-Path $workDir 'restore.sql'

    Write-Step 'Decifrando'
    Invoke-Native -Exe 'age' -Arguments @('-d', '-i', $IdentityFile, '-o', $dumpFile, $dataEnc) -What 'Decifrar o backup (chave privada errada?)' | Out-Null
    Invoke-Native -Exe 'pg_restore' -Arguments @('--data-only', '--no-owner', '--no-privileges', "--file=$sqlFile", $dumpFile) -What 'Preparar o SQL de restauração' | Out-Null

    $publicPrivate = @($tables | Where-Object { $_ -notlike 'auth.*' }) -join ', '
    $truncateSql = "truncate table $publicPrivate restart identity cascade; delete from auth.identities; delete from auth.users;"
    if ($filled.Count -gt 0) {
        Write-Step 'Esvaziando o destino (-Truncate)'
        Invoke-Native -Exe 'psql' -What 'Esvaziar o destino' -Arguments @('-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-c', $truncateSql) | Out-Null
    }

    Write-Step 'Restaurando (uma transação só; gatilhos de auth.users desligados na sessão)'
    Invoke-Native -Exe 'psql' -What 'Restauração' -Arguments @(
        '-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction',
        '-c', 'set session_replication_role = replica',
        '-f', $sqlFile
    ) | Out-Null

    # ---- conferência final ----------------------------------------------------------------------
    Write-Step 'Conferindo as contagens de linhas'
    $after = Get-RowCounts $tables
    $bad = @()
    foreach ($t in $tables) {
        $ok = ($after[$t] -eq $expected[$t])
        $mark = 'ok'
        if (-not $ok) { $mark = 'DIFERENTE'; $bad += $t }
        Write-Host ("    {0,-28} esperado {1,5}  restaurado {2,5}  {3}" -f $t, $expected[$t], $after[$t], $mark)
    }
    if ($bad.Count -gt 0) {
        $hint = ''
        $prop = $manifest.PSObject.Properties['counts_changed_during_backup']
        if ($prop -and @($prop.Value).Count -gt 0) { $hint = " Atenção: o backup avisou que as linhas de ($(@($prop.Value) -join ', ')) mudaram enquanto ele rodava; a diferença pode vir daí." }
        throw "As contagens não conferem em: $($bad -join ', ').$hint Os dados continuam no destino para você inspecionar."
    }
    Write-Step 'Restauração conferida: todas as tabelas voltaram com a mesma quantidade de linhas.'

    # O projeto de teste só deve ter dados fictícios: depois de conferir, apaga os dados reais restaurados
    # e recria o grupo padrão, que a migration 20261208020000 cria em todo projeto novo.
    if ($KeepData) {
        Write-Warning 'Os dados restaurados foram mantidos (-KeepData). Apague-os do projeto de teste quando terminar.'
    } else {
        Write-Step 'Limpando o destino (os dados reais não ficam no projeto de teste; use -KeepData para manter)'
        $cleanSql = $truncateSql + " insert into public.study_groups (name, is_default) values ('Borges e Emilly', true);"
        Invoke-Native -Exe 'psql' -What 'Limpeza do destino' -Arguments @('-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-c', $cleanSql) | Out-Null
        Write-Step 'Destino limpo e com o grupo padrão recriado.'
    }
}
finally {
    Clear-DbEnvironment
    if ($workDir -and (Test-Path -LiteralPath $workDir)) { Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue }
}

<#
.SYNOPSIS
  Backup criptografado dos dados do banco (#66). Roda na sua máquina e só LÊ o banco.

.DESCRIPTION
  Gera, em BACKUP_DIR (padrão: $HOME\Backups\plataforma):
    plataforma-<data>-data.dump.age    dados de public, private, auth.users e auth.identities
    plataforma-<data>-schema.sql.age   estrutura de public e private (só para consulta)
    plataforma-<data>.json             lista de tabelas, contagem de linhas e hash dos arquivos (sem dados pessoais)
  Os arquivos saem criptografados com a chave PÚBLICA do age (BACKUP_AGE_RECIPIENT). Quem faz o backup não
  precisa da chave privada; só quem restaura precisa. O texto puro só existe numa pasta temporária, apagada no fim.

  Use -DryRun para conferir configuração, ferramentas e conexão sem gravar nada.
#>
[CmdletBinding()]
param([switch]$DryRun)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Import-EnvFile (Join-Path $repoRoot 'web\.env.backup.local')

$workDir = $null
try {
    # ---- configuração --------------------------------------------------------------------------
    $url = Get-Setting 'BACKUP_DATABASE_URL' -Required
    $recipient = Get-Setting 'BACKUP_AGE_RECIPIENT' -Required
    $ca = Get-Setting 'BACKUP_DATABASE_CA'
    $keep = [int](Get-Setting 'BACKUP_KEEP' -Default '8')
    $outDir = Get-Setting 'BACKUP_DIR' -Default (Join-Path $HOME 'Backups\plataforma')

    if ($recipient -notmatch '^age1[a-z0-9]{50,}$') {
        throw 'BACKUP_AGE_RECIPIENT deve ser a chave PÚBLICA do age (começa com age1...), não a chave privada.'
    }
    if ($keep -lt 1) { throw 'BACKUP_KEEP deve ser pelo menos 1.' }

    Use-PostgresClientIfFound
    Assert-Tool 'pg_dump' 'Instale o cliente do PostgreSQL 17 ou mais novo (veja scripts/backup/README.md).'
    Assert-Tool 'pg_restore' 'Vem junto com o cliente do PostgreSQL.'
    Assert-Tool 'psql' 'Vem junto com o cliente do PostgreSQL.'
    Assert-Tool 'age' 'Instale com: winget install FiloSottile.age'

    $conn = ConvertFrom-DatabaseUrl $url
    Set-DbEnvironment -Conn $conn -CaPath $ca

    # ---- conexão e versões ----------------------------------------------------------------------
    Write-Step "Conectando em $($conn.Host) (banco $($conn.Database))"
    $serverMajor = Get-ServerMajor
    $dumpMajor = Get-PgMajor 'pg_dump'
    if ($dumpMajor -lt $serverMajor) {
        throw "O pg_dump é versão $dumpMajor e o servidor é $serverMajor. Instale o cliente do PostgreSQL $serverMajor ou mais novo."
    }
    $tables = Get-BackupTables
    Write-Step "Servidor PostgreSQL $serverMajor, pg_dump $dumpMajor, $($tables.Count) tabelas no backup"

    if ($DryRun) {
        Write-Step "Teste (-DryRun): configuração, ferramentas e conexão estão corretas. Nada foi gravado."
        Write-Step "Destino: $outDir (guardar as últimas $keep cópias)"
        return
    }

    # ---- dump em pasta temporária ---------------------------------------------------------------
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $base = "plataforma-$stamp"
    $workDir = Join-Path ([IO.Path]::GetTempPath()) ("plataforma-backup-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $workDir | Out-Null
    $dataFile = Join-Path $workDir 'data.dump'
    $schemaFile = Join-Path $workDir 'schema.sql'

    Write-Step 'Lendo as contagens de linhas'
    $counts = Get-RowCounts $tables

    Write-Step 'Gerando o dump dos dados'
    # Cada tabela (e sequência) é listada por nome: com --table o pg_dump ignora --schema, então misturar os dois
    # deixaria as tabelas de public e private de fora.
    $dumpArgs = @('--format=custom', '--data-only', '--no-owner', '--no-privileges')
    foreach ($t in @($tables + (Get-BackupSequences))) { $dumpArgs += "--table=$t" }
    $dumpArgs += "--file=$dataFile"
    Invoke-Native -Exe 'pg_dump' -What 'pg_dump dos dados' -Arguments $dumpArgs | Out-Null

    Write-Step 'Gerando o dump da estrutura'
    Invoke-Native -Exe 'pg_dump' -What 'pg_dump da estrutura' -Arguments @(
        '--schema-only', '--no-owner', '--no-privileges', '--schema=public', '--schema=private',
        "--file=$schemaFile"
    ) | Out-Null

    # ---- conferência: o dump precisa ser legível e conter todas as tabelas ---------------------
    Write-Step 'Conferindo o conteúdo do dump'
    $toc = Invoke-Native -Exe 'pg_restore' -Arguments @('--list', $dataFile) -What 'Leitura do dump (pg_restore --list)'
    # Só exige entrada no dump das tabelas que têm linhas: o que importa é que nenhum dado fique de fora.
    $missing = @()
    foreach ($t in $tables) {
        if ($counts[$t] -le 0) { continue }
        $parts = $t.Split('.')
        $pattern = 'TABLE DATA\s+' + [regex]::Escape($parts[0]) + '\s+' + [regex]::Escape($parts[1]) + '\b'
        if ($toc -notmatch $pattern) { $missing += $t }
    }
    if ($missing.Count -gt 0) { throw "O dump não contém os dados de: $($missing -join ', ')" }
    if ((Get-Item $schemaFile).Length -lt 100) { throw 'O dump da estrutura saiu vazio.' }

    # As contagens foram lidas antes do dump. Se o número de linhas mudou enquanto ele rodava, o manifesto
    # pode divergir do dump; a restauração avisaria "DIFERENTE" por esse motivo e não por defeito do backup.
    $countsAfter = Get-RowCounts $tables
    $changed = @($tables | Where-Object { $counts[$_] -ne $countsAfter[$_] })
    if ($changed.Count -gt 0) {
        Write-Warning "As linhas mudaram durante o backup em: $($changed -join ', '). O backup foi gravado, mas a conferência de contagens dessas tabelas pode divergir na restauração. Rode de novo se quiser uma cópia exata."
    }

    # ---- criptografia e gravação ----------------------------------------------------------------
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $dataOut = Join-Path $outDir "$base-data.dump.age"
    $schemaOut = Join-Path $outDir "$base-schema.sql.age"

    Write-Step 'Criptografando (age)'
    Invoke-Native -Exe 'age' -Arguments @('-r', $recipient, '-o', $dataOut, $dataFile) -What 'Criptografia dos dados' | Out-Null
    Invoke-Native -Exe 'age' -Arguments @('-r', $recipient, '-o', $schemaOut, $schemaFile) -What 'Criptografia da estrutura' | Out-Null
    foreach ($f in @($dataOut, $schemaOut)) {
        if (-not (Test-Path -LiteralPath $f) -or (Get-Item -LiteralPath $f).Length -lt 50) { throw "Arquivo criptografado inválido: $f" }
    }

    $manifest = [ordered]@{
        created_at     = (Get-Date).ToString('o')
        server_major   = $serverMajor
        pg_dump_major  = $dumpMajor
        files          = [ordered]@{
            data   = [ordered]@{ name = (Split-Path $dataOut -Leaf);   sha256 = (Get-FileHash -LiteralPath $dataOut -Algorithm SHA256).Hash;   bytes = (Get-Item -LiteralPath $dataOut).Length }
            schema = [ordered]@{ name = (Split-Path $schemaOut -Leaf); sha256 = (Get-FileHash -LiteralPath $schemaOut -Algorithm SHA256).Hash; bytes = (Get-Item -LiteralPath $schemaOut).Length }
        }
        row_counts     = $counts
        counts_changed_during_backup = $changed
    }
    $manifestPath = Join-Path $outDir "$base.json"
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifestPath -Encoding UTF8

    # ---- retenção: só mexe em arquivos plataforma-AAAAMMDD-HHMMSS* desta pasta -------------------
    $sets = @(Get-ChildItem -LiteralPath $outDir -Filter 'plataforma-*.json' | Where-Object { $_.BaseName -match '^plataforma-\d{8}-\d{6}$' } | Sort-Object Name -Descending)
    $old = @($sets | Select-Object -Skip $keep)
    foreach ($m in $old) {
        Get-ChildItem -LiteralPath $outDir -Filter "$($m.BaseName)*" | Remove-Item -Force
        Write-Step "Cópia antiga removida: $($m.BaseName)"
    }

    $totalRows = ($counts.Values | Measure-Object -Sum).Sum
    Write-Step "Pronto: $base ($totalRows linhas em $($tables.Count) tabelas)"
    Write-Host "    Pasta: $outDir"
    Write-Host '    Lembrete: copie esta pasta também para fora deste computador (disco externo ou nuvem pessoal). Os arquivos já estão criptografados.'
}
finally {
    Clear-DbEnvironment
    if ($workDir -and (Test-Path -LiteralPath $workDir)) { Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue }
}

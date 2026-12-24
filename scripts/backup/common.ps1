# Funções compartilhadas pelos scripts de backup e restauração (#66).
# Regras: nenhum segredo é impresso, a senha do banco nunca vai na linha de comando
# (só em variáveis de ambiente do processo) e a conexão confere o certificado do servidor.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step {
    param([string]$Message)
    Write-Host "==> $Message"
}

# Lê um arquivo KEY=VALUE (por exemplo web/.env.backup.local) e define as variáveis do processo.
# Variáveis que já existem no ambiente têm prioridade. Os valores nunca são impressos.
function Import-EnvFile {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return }
    foreach ($line in Get-Content -LiteralPath $Path) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -lt 1) { continue }
        $key = $t.Substring(0, $i).Trim()
        $val = $t.Substring($i + 1).Trim()
        if ($val.Length -ge 2 -and (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'")))) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        if ($val -ne '' -and -not [Environment]::GetEnvironmentVariable($key, 'Process')) {
            [Environment]::SetEnvironmentVariable($key, $val, 'Process')
        }
    }
}

function Get-Setting {
    param([string]$Name, [switch]$Required, [string]$Default = '')
    $v = [Environment]::GetEnvironmentVariable($Name, 'Process')
    if ([string]::IsNullOrWhiteSpace($v)) {
        if ($Required) { throw "Falta a variável $Name (defina em web/.env.backup.local; veja scripts/backup/README.md)." }
        return $Default
    }
    return $v
}

# O instalador do PostgreSQL no Windows não coloca a pasta bin no PATH. Se o pg_dump não estiver no PATH,
# procura em C:\Program Files\PostgreSQL\<versão>\bin (a versão mais nova) e usa só neste processo.
function Use-PostgresClientIfFound {
    if (Get-Command 'pg_dump' -ErrorAction SilentlyContinue) { return }
    $root = Join-Path $env:ProgramFiles 'PostgreSQL'
    if (-not (Test-Path -LiteralPath $root)) { return }
    $bin = Get-ChildItem -LiteralPath $root -Directory |
        Sort-Object { [int](($_.Name -replace '\D', '') + '0') } -Descending |
        ForEach-Object { Join-Path $_.FullName 'bin' } |
        Where-Object { Test-Path -LiteralPath (Join-Path $_ 'pg_dump.exe') } |
        Select-Object -First 1
    if ($bin) { $env:PATH = "$bin;$env:PATH" }
}

function Assert-Tool {
    param([string]$Name, [string]$Hint)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Ferramenta '$Name' não encontrada no PATH. $Hint"
    }
}

# Executa um programa externo e devolve só o stdout, como texto. Falha se o código de saída não for 0.
# - O código de saída decide, não o stderr (no Windows PowerShell 5.1, texto no stderr vira erro com
#   $ErrorActionPreference = 'Stop').
# - stdout e stderr ficam separados: avisos do psql no stderr não podem entrar na leitura das consultas.
# - Na mensagem de erro, as linhas DETAIL/CONTEXT/QUERY/STATEMENT do PostgreSQL são omitidas: elas repetem
#   o conteúdo da linha que falhou (e-mails, por exemplo) e a pessoa costuma colar o erro em issues e conversas.
function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$What)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $stdout = New-Object 'System.Collections.Generic.List[string]'
    $stderr = New-Object 'System.Collections.Generic.List[string]'
    try {
        & $Exe @Arguments 2>&1 | ForEach-Object {
            if ($_ -is [System.Management.Automation.ErrorRecord]) { $stderr.Add("$_") } else { $stdout.Add("$_") }
        }
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) {
        $source = @($stderr)
        if ($source.Count -eq 0) { $source = @($stdout) }
        $safe = $source | ForEach-Object {
            if ($_ -match '^\s*(DETAIL|CONTEXT|QUERY|STATEMENT|HINT):') { '<linha ' + ($Matches[1]) + ' omitida: pode conter dados>' } else { $_ }
        }
        $tail = ($safe | Select-Object -Last 8) -join [Environment]::NewLine
        throw "$What falhou (código $code).$([Environment]::NewLine)$tail"
    }
    return ($stdout -join [Environment]::NewLine)
}

# Nomes de tabela que o script aceita montar em SQL sem aspas. Diferencia maiúsculas de minúsculas de propósito.
function Test-SafeTableName {
    param([string]$Name)
    return ($Name -cmatch '^[a-z_]+\.[a-z0-9_]+$')
}

# Lê a saída de uma consulta que devolve um nome de tabela por linha. Um nome fora do padrão derruba o script:
# ignorar em silêncio deixaria a tabela de fora do backup sem ninguém perceber.
function ConvertTo-TableList {
    param([string]$Text, [string]$What)
    $list = @()
    foreach ($line in ($Text -split "\r?\n")) {
        $n = $line.Trim()
        if ($n -eq '') { continue }
        if (-not (Test-SafeTableName $n)) {
            throw "$What devolveu um nome fora do padrão (letras minúsculas, números e _): '$n'. O script não sabe incluí-lo com segurança; ajuste o script antes de continuar."
        }
        $list += $n
    }
    return $list
}

# Divide a URL de conexão em partes. A senha pode vir codificada (%40 etc.).
function ConvertFrom-DatabaseUrl {
    param([string]$Url)
    try { $u = [System.Uri]$Url } catch { throw 'A URL do banco não é válida (o valor não é mostrado de propósito).' }
    if ($u.Scheme -ne 'postgres' -and $u.Scheme -ne 'postgresql') {
        throw 'A URL do banco precisa começar com postgresql://'
    }
    $info = $u.UserInfo
    $idx = $info.IndexOf(':')
    if ($idx -lt 1) { throw 'A URL do banco precisa ter usuário e senha (postgresql://usuario:senha@host:porta/banco).' }
    $port = 5432
    if ($u.Port -gt 0) { $port = $u.Port }
    $hostName = $u.Host
    if ($u.HostNameType -eq 'IPv6') {
        # O .NET reescreve [::1] como 0000:0000:...:0001 e com colchetes; o PGHOST quer a forma curta, sem colchetes.
        $hostName = [System.Net.IPAddress]::Parse($u.DnsSafeHost).ToString()
    }
    $user = [Uri]::UnescapeDataString($info.Substring(0, $idx))
    $database = $u.AbsolutePath.TrimStart('/')
    if ($database -eq '') { $database = 'postgres' }

    # Identificador do projeto Supabase: o mesmo projeto aparece por endereços diferentes
    # (pooler: usuário postgres.<ref>; conexão direta: host db.<ref>.supabase.co).
    $ref = $null
    if ($user -match '^[^.]+\.(.+)$') { $ref = $Matches[1] }
    elseif ($hostName -match '^db\.([^.]+)\.supabase\.co$') { $ref = $Matches[1] }

    return [pscustomobject]@{
        Host       = $hostName
        Port       = $port
        User       = $user
        Password   = [Uri]::UnescapeDataString($info.Substring($idx + 1))
        Database   = $database
        ProjectRef = $ref
    }
}

function Test-LocalHost {
    param([string]$HostName)
    if ($HostName -eq 'localhost') { return $true }
    $ip = $null
    if ([System.Net.IPAddress]::TryParse($HostName, [ref]$ip)) { return [System.Net.IPAddress]::IsLoopback($ip) }
    return $false
}

# Define as variáveis PG* do processo (a senha não aparece na linha de comando nem na lista de processos).
function Set-DbEnvironment {
    param($Conn, [string]$CaPath)
    # Variáveis do libpq que o usuário pode ter no ambiente e que desviariam a conexão para outro lugar
    # (PGSERVICE vale mais que PGHOST; PGHOSTADDR troca o servidor sem mudar o nome mostrado).
    Clear-DbEnvironment
    $env:PGHOST = $Conn.Host
    $env:PGPORT = [string]$Conn.Port
    $env:PGUSER = $Conn.User
    $env:PGPASSWORD = $Conn.Password
    $env:PGDATABASE = $Conn.Database
    if (Test-LocalHost $Conn.Host) {
        $env:PGSSLMODE = 'disable'
        Remove-Item Env:PGSSLROOTCERT -ErrorAction SilentlyContinue
    } else {
        if ([string]::IsNullOrWhiteSpace($CaPath)) {
            throw 'Banco remoto sem certificado: defina o caminho do certificado raiz do Supabase (veja README).'
        }
        if (-not (Test-Path -LiteralPath $CaPath)) { throw "O certificado raiz não foi encontrado em: $CaPath" }
        $env:PGSSLMODE = 'verify-full'
        $env:PGSSLROOTCERT = $CaPath
    }
}

function Clear-DbEnvironment {
    foreach ($n in 'PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSERVICE', 'PGSERVICEFILE',
                   'PGSSLMODE', 'PGSSLROOTCERT', 'PGSSLCERT', 'PGSSLKEY', 'PGSSLCRL', 'PGOPTIONS') {
        Remove-Item "Env:$n" -ErrorAction SilentlyContinue
    }
}

function Get-PgMajor {
    param([string]$ToolName)
    $text = Invoke-Native -Exe $ToolName -Arguments @('--version') -What "$ToolName --version"
    if ($text -match '(\d+)(\.\d+)*') { return [int]$Matches[1] }
    throw "Não consegui ler a versão de $ToolName."
}

function Get-ServerMajor {
    $n = Invoke-Native -Exe 'psql' -Arguments @('-X', '-At', '-c', 'show server_version_num') -What 'Consulta da versão do servidor'
    return [int][math]::Floor([int]($n.Trim()) / 10000)
}

# Tabelas que entram no backup: tudo de public e private, mais os usuários e as identidades do login.
# (Sessões e tokens de login de auth.* ficam de fora de propósito.)
$script:ExtraTables = @('auth.users', 'auth.identities')

function Get-BackupTables {
    $sql = "select schemaname || '.' || tablename from pg_tables where schemaname in ('public','private') order by 1"
    $out = Invoke-Native -Exe 'psql' -Arguments @('-X', '-At', '-c', $sql) -What 'Lista de tabelas'
    $tables = @(ConvertTo-TableList $out 'A lista de tabelas')
    return @($tables + $script:ExtraTables)
}

# Sequências de public e private (hoje não há nenhuma; se uma tabela futura usar identity ou serial,
# o valor atual da sequência entra no backup junto).
function Get-BackupSequences {
    $sql = "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'S' and n.nspname in ('public','private') order by 1"
    $out = Invoke-Native -Exe 'psql' -Arguments @('-X', '-At', '-c', $sql) -What 'Lista de sequências'
    return @(ConvertTo-TableList $out 'A lista de sequências')
}

# Conta as linhas de cada tabela. Devolve um hashtable nome -> contagem.
function Get-RowCounts {
    param([string[]]$Tables)
    $parts = foreach ($t in $Tables) {
        if (-not (Test-SafeTableName $t)) { throw "Nome de tabela inesperado: $t" }
        "select '$t' as t, count(*) as n from $t"
    }
    $sql = ($parts -join ' union all ') + ' order by 1'
    $out = Invoke-Native -Exe 'psql' -Arguments @('-X', '-At', '-F', '|', '-c', $sql) -What 'Contagem de linhas'
    $result = @{}
    foreach ($line in ($out -split "\r?\n")) {
        $p = $line.Split('|')
        if ($p.Count -eq 2 -and $p[0] -ne '') { $result[$p[0]] = [int64]$p[1] }
    }
    # Uma contagem que não voltou NÃO pode virar "zero" (o restaurador trataria a tabela como vazia).
    $lost = @($Tables | Where-Object { -not $result.ContainsKey($_) })
    if ($lost.Count -gt 0) { throw "A contagem de linhas não trouxe: $($lost -join ', ')." }
    return $result
}

param(
    [string]$BackupDirectory = (Join-Path $env:USERPROFILE 'AureliaRoastersBackups'),
    [string]$DefaultsFile = $env:AURELIA_MYSQL_DEFAULTS_FILE
)

$mysqlBin = if ($env:XAMPP_HOME) {
    Join-Path $env:XAMPP_HOME 'mysql\bin'
} else {
    'C:\xampp\mysql\bin'
}
$dumpPath = Join-Path $mysqlBin 'mysqldump.exe'
$database = if ($env:AURELIA_DB_NAME) { $env:AURELIA_DB_NAME } else { 'aurelia_roasters' }
$dbHost = if ($env:AURELIA_DB_HOST) { $env:AURELIA_DB_HOST } else { '127.0.0.1' }
$dbUser = if ($env:AURELIA_DB_USER) { $env:AURELIA_DB_USER } else { 'root' }

if (!(Test-Path -LiteralPath $dumpPath -PathType Leaf)) {
    throw "mysqldump was not found at $dumpPath. Set XAMPP_HOME or update the backup script path."
}
if ($DefaultsFile -and !(Test-Path -LiteralPath $DefaultsFile -PathType Leaf)) {
    throw "The MySQL defaults file was not found at $DefaultsFile."
}

New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outputPath = Join-Path $BackupDirectory "aurelia_roasters-$timestamp.sql"
$errorPath = Join-Path $BackupDirectory "aurelia_roasters-$timestamp.err"
$arguments = @()

if ($DefaultsFile) {
    $arguments += "--defaults-extra-file=`"$DefaultsFile`""
}
$arguments += "--host=$dbHost"
if (!$DefaultsFile -or $env:AURELIA_DB_USER) {
    $arguments += "--user=$dbUser"
}
$arguments += @(
    '--single-transaction',
    '--quick',
    '--routines',
    '--triggers',
    '--databases',
    $database
)

try {
    $process = Start-Process `
        -FilePath $dumpPath `
        -ArgumentList $arguments `
        -NoNewWindow `
        -Wait `
        -PassThru `
        -RedirectStandardOutput $outputPath `
        -RedirectStandardError $errorPath

    if ($process.ExitCode -ne 0) {
        $details = if (Test-Path -LiteralPath $errorPath) { Get-Content -LiteralPath $errorPath -Raw } else { 'No error details were returned.' }
        throw "Database backup failed with exit code $($process.ExitCode): $details"
    }
    if (!(Test-Path -LiteralPath $outputPath -PathType Leaf) -or (Get-Item -LiteralPath $outputPath).Length -eq 0) {
        throw 'Database backup completed without producing a non-empty SQL file.'
    }

    Write-Output "Database backup created: $outputPath"
} catch {
    if (Test-Path -LiteralPath $outputPath) {
        Remove-Item -LiteralPath $outputPath -Force
    }
    throw
} finally {
    if (Test-Path -LiteralPath $errorPath) {
        Remove-Item -LiteralPath $errorPath -Force
    }
}

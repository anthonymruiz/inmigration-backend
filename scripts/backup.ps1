param(
  [Parameter(Mandatory = $true)]
  [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$defaultsFile = $env:MYSQL_CNF
$database = $env:DB_NAME

if ([string]::IsNullOrWhiteSpace($defaultsFile) -or -not (Test-Path -LiteralPath $defaultsFile -PathType Leaf)) {
  throw 'Set MYSQL_CNF to a protected MySQL option file before running this backup.'
}
if ([string]::IsNullOrWhiteSpace($database) -or $database -notmatch '^[A-Za-z0-9_]+$') {
  throw 'Set DB_NAME to a valid MySQL database name.'
}

$directory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $directory "$database-$timestamp.sql"
$partialPath = "$backupPath.partial"
$arguments = @(
  "--defaults-extra-file=$defaultsFile",
  '--single-transaction',
  '--routines',
  '--triggers',
  '--databases',
  $database,
  "--result-file=$partialPath"
)

& mysqldump @arguments
if ($LASTEXITCODE -ne 0) {
  throw "mysqldump failed with exit code $LASTEXITCODE. Partial output: $partialPath"
}
Move-Item -LiteralPath $partialPath -Destination $backupPath
Write-Output "Backup created: $backupPath"

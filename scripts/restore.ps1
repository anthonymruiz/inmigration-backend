param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,
  [switch]$ConfirmRestore
)

$ErrorActionPreference = 'Stop'
$defaultsFile = $env:MYSQL_CNF
$database = $env:DB_NAME

if (-not $ConfirmRestore) {
  throw 'Restore can overwrite existing records. Re-run with -ConfirmRestore after verifying the target database and backup.'
}
if ([string]::IsNullOrWhiteSpace($defaultsFile) -or -not (Test-Path -LiteralPath $defaultsFile -PathType Leaf)) {
  throw 'Set MYSQL_CNF to a protected MySQL option file before running this restore.'
}
if ([string]::IsNullOrWhiteSpace($database) -or $database -notmatch '^[A-Za-z0-9_]+$') {
  throw 'Set DB_NAME to a valid MySQL database name.'
}
$sourcePath = [System.IO.Path]::GetFullPath($BackupPath)
if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
  throw "Backup file not found: $sourcePath"
}

$startInfo = [System.Diagnostics.ProcessStartInfo]::new()
$startInfo.FileName = 'mysql'
$startInfo.Arguments = "--defaults-extra-file=`"$defaultsFile`" `"$database`""
$startInfo.UseShellExecute = $false
$startInfo.RedirectStandardInput = $true
$startInfo.StandardInputEncoding = [System.Text.UTF8Encoding]::new($false)
$process = [System.Diagnostics.Process]::new()
$process.StartInfo = $startInfo
if (-not $process.Start()) {
  throw 'Could not start the mysql client.'
}

try {
  $reader = [System.IO.StreamReader]::new($sourcePath, [System.Text.Encoding]::UTF8, $true)
  try {
    while (($line = $reader.ReadLine()) -ne $null) {
      $process.StandardInput.WriteLine($line)
    }
  } finally {
    $reader.Dispose()
    $process.StandardInput.Close()
  }
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) {
    throw "mysql restore failed with exit code $($process.ExitCode)."
  }
  Write-Output "Backup restored into database '$database'. Matching tables may have been replaced by the backup."
} finally {
  $process.Dispose()
}

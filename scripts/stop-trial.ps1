$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$board = (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4317 -State Listen).OwningProcess
$web = (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4318 -State Listen -ErrorAction SilentlyContinue).OwningProcess
$runner = Get-CimInstance Win32_Process -Filter "ProcessId=$board"
if (!$web -and $runner.Name -eq 'node.exe' -and $runner.CommandLine.Contains((Join-Path $root 'scripts\trial.mjs'))) {
    Stop-Process -Id $board
    Write-Output 'Standalone trial stopped.'
    exit 0
}
$hostProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$web"
if ($hostProcess.ParentProcessId -ne $board -or $runner.Name -ne 'node.exe' -or
    $hostProcess.Name -ne 'node.exe' -or $runner.CommandLine -notmatch 'scripts[/\\]trial\.mjs' -or
    !$hostProcess.CommandLine.Contains((Join-Path $root 'scripts\trial.patch.yml'))) {
    throw 'Ports do not belong to this trial. Nothing stopped.'
}
Stop-Process -Id $web
Write-Output 'Trial host stopped. The board will close with it.'

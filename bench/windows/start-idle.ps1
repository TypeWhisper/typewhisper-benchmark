# Starts idle.py in the session of the person at the computer. Only the task scheduler can do that,
# so a task without elevated rights exists for a few seconds and is deleted right after the start.
param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][long]$End, [string]$Python = 'C:\Python314\pythonw.exe')
$ErrorActionPreference = 'Stop'
$name = 'tw-benchmark-idle-' + [guid]::NewGuid().ToString('N')
# The task starts in another folder, and a backslash before the closing quote would escape it.
$Folder = (Resolve-Path -LiteralPath $Folder).ProviderPath
$quoted = $Folder -replace '(\\+)$', '$1$1'
$action = New-ScheduledTaskAction -Execute $Python -Argument "-I `"$PSScriptRoot\idle.py`" `"$quoted`" $End"
$user = (Get-CimInstance Win32_ComputerSystem).UserName
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 14)
$null = Register-ScheduledTask -TaskName $name -Action $action -Principal $principal -Settings $settings
try {
  Start-ScheduledTask -TaskName $name
  Start-Sleep 4
} finally {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
}
"task left over: $(@(Get-ScheduledTask | Where-Object TaskName -like 'tw-benchmark-idle-*').Count)"
Start-Sleep 4
$file = Get-Item "$Folder\idle.txt"
"idle for $(Get-Content $file) s, written $([math]::Round(((Get-Date) - $file.LastWriteTime).TotalSeconds, 1)) s ago"

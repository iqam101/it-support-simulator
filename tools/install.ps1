# Installs the built simulator for the current Windows user (no admin rights needed):
#   - copies the app to  %LOCALAPPDATA%\Programs\IT Support Simulator
#   - adds a Desktop shortcut and a Start Menu shortcut
#   - opens the app
# Run from the project folder:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\install.ps1
# To uninstall: delete that folder and the two shortcuts.
$ErrorActionPreference = 'Stop'

$name = 'IT Support Simulator'
$src  = Join-Path $PSScriptRoot "..\dist\$name-win32-x64"
$dest = Join-Path $env:LOCALAPPDATA "Programs\$name"
$exe  = Join-Path $dest "$name.exe"

if (-not (Test-Path (Join-Path $src "$name.exe"))) { throw "The app has not been built yet. Run 'npm run release' first." }

# Files cannot be replaced while the installed copy is open.
$running = Get-Process $name -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase) }
if ($running) { throw "$name is open. Close it, then run this installer again." }

Write-Host "Copying the app to $dest ..."
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy $src $dest /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copy failed (robocopy exit code $LASTEXITCODE)." }

$shell = New-Object -ComObject WScript.Shell
$links = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop'))  "$name.lnk"),
  (Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk")
)
foreach ($lnk in $links) {
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = $exe
  $s.WorkingDirectory = $dest
  $s.Description = 'Training simulator for IT Support Specialists'
  $s.Save()
  Write-Host "Shortcut: $lnk"
}

$size = [math]::Round(((Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum) / 1MB)
Write-Host "Installed $name ($size MB) to $dest"
Start-Process $exe
Write-Host "INSTALL-OK: $name is starting."

# Creates the desktop shortcut that launches the app.
#
# Run once:  powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
#
# ASCII-only on purpose (see launch.ps1): the display name comes from
# package.json, which is read as UTF-8, so a non-Latin name survives intact.

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$name = if ($pkg.productName) { $pkg.productName } else { 'LiveMatches' }

$icon = Join-Path $root 'assets\icon.ico'
$launcher = Join-Path $root 'scripts\launch.ps1'
foreach ($required in @($icon, $launcher)) {
    if (-not (Test-Path $required)) { throw "Missing: $required" }
}

$target = Join-Path $PSHOME 'powershell.exe'
$arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcher`""

$shell = New-Object -ComObject WScript.Shell
$destinations = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"),
    (Join-Path ([Environment]::GetFolderPath('StartMenu')) "Programs\$name.lnk")
)

foreach ($path in $destinations) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $target
    $link.Arguments = $arguments
    $link.WorkingDirectory = $root
    $link.IconLocation = "$icon,0"
    $link.Description = "$name - live football scores"
    $link.WindowStyle = 7   # start minimised, so the host console stays out of the way
    $link.Save()
    Write-Output "created: $path"
}

Write-Output ""
Write-Output "Done. Double-click the icon on your Desktop to start the app."

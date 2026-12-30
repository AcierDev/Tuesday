# Tries real updates on Windows: the published version to this build, then this build to a pretend newer one.
$ErrorActionPreference = "Stop"
$Port = 8123; $WaitSeconds = 240; $NextVersion = "99.0.0"
$App = Join-Path $env:LOCALAPPDATA "Programs/everwood-windows/Everwood.exe"
$Cache = Join-Path $env:LOCALAPPDATA "everwood-windows-updater"
$Version = (Get-Content package.json | ConvertFrom-Json).version

function Installed { if (Test-Path $App) { (Get-Item $App).VersionInfo.ProductVersion } }
function Show-State {
  Get-Process Everwood -ErrorAction SilentlyContinue | Format-Table Id, MainWindowHandle, MainWindowTitle | Out-String | Write-Host
  Get-ChildItem $Cache -Recurse -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_.FullName $_.Length }
  foreach ($log in "server.txt", "app.txt", "app-errors.txt") { if (Test-Path $log) { Write-Host "--- $log"; Get-Content $log | Write-Host } }
}
function Wait-For($what, [scriptblock]$test) {
  $end = (Get-Date).AddSeconds($WaitSeconds)
  while (-not (& $test)) { if ((Get-Date) -gt $end) { Show-State; throw "Timed out: $what. Installed: $(Installed)" }; Start-Sleep 2 }
  Write-Host "ok: $what"
}
function Close-App { Get-Process Everwood -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() } }
function Update-From($folder, $expected, [string[]]$arguments) {
  # The installed app asks this machine for updates instead of the live site.
  Set-Content (Join-Path (Split-Path $App) "resources/app-update.yml") "provider: generic`nurl: http://127.0.0.1:$Port/`nupdaterCacheDirName: everwood-windows-updater"
  Remove-Item $Cache -Recurse -Force -ErrorAction SilentlyContinue
  $server = Start-Process python -ArgumentList "-m", "http.server", $Port, "--bind", "127.0.0.1", "--directory", $folder -PassThru -RedirectStandardError server.txt
  try {
    Wait-For "serving updates" { try { (Invoke-WebRequest "http://127.0.0.1:$Port/latest.yml").StatusCode -eq 200 } catch { $false } }
    if ($arguments) { Start-Process $App -ArgumentList $arguments -RedirectStandardOutput app.txt -RedirectStandardError app-errors.txt } else {
      Start-Process $App -RedirectStandardOutput app.txt -RedirectStandardError app-errors.txt
      Wait-For "downloaded $expected by itself" { Test-Path (Join-Path $Cache "pending/update-info.json") }
      Start-Sleep 5
      Wait-For "closed" { Close-App; -not (Get-Process Everwood -ErrorAction SilentlyContinue) }
    }
    Wait-For "installed $expected by itself" { "$(Installed)" -like "$expected*" }
  } finally { Stop-Process $server -Force -ErrorAction SilentlyContinue }
}

$published = gh release list --repo $env:GITHUB_REPOSITORY --limit 100 --json tagName --jq '.[].tagName' | Where-Object { $_ -like "windows-v*" -and $_ -ne "windows-v$Version" } | Select-Object -First 1
if (-not $published) { throw "There is no published version to update from." }
gh release download $published --repo $env:GITHUB_REPOSITORY --pattern "Everwood-Setup-*.exe" --dir old
npx electron-builder --win nsis --x64 --publish never "-c.extraMetadata.version=$NextVersion" "-c.directories.output=next"
if ($LASTEXITCODE -ne 0) { throw "Could not build the pretend newer version." }

Get-Process Everwood -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process (Join-Path (Split-Path $App) "Uninstall Everwood.exe") -ArgumentList "/S" -Wait
Wait-For "removed this build" { -not (Test-Path $App) }
Start-Process (Get-ChildItem old/Everwood-Setup-*.exe).FullName -ArgumentList "/S" -Wait
$start = $published -replace "windows-v", ""
Wait-For "installed the published $start" { "$(Installed)" -like "$start*" }

Update-From (Resolve-Path dist).Path $Version
Update-From (Resolve-Path next).Path $NextVersion @("--update-quiet-s=1")
Wait-For "opened again by itself after updating" { Get-Process Everwood -ErrorAction SilentlyContinue }
Get-Process Everwood | Stop-Process -Force

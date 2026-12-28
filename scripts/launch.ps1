# Desktop launcher.
#
# Builds the UI on first run, starts the API (which also serves the built UI),
# opens it in a chromeless browser window, and shuts the server down again when
# that window is closed.
#
# Kept deliberately ASCII-only: Windows PowerShell 5.1 reads .ps1 files as ANSI
# unless they carry a BOM, so the display name is read from package.json
# instead of being written here.

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
# PORT is inherited by the server process, and dotenv will not override it.
$port = if ($env:PORT) { $env:PORT } else { 4000 }
$url = "http://localhost:$port"

# There is no console to print to, so every run leaves a trail here.
$logDir = Join-Path $env:LOCALAPPDATA 'LiveMatches'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'launch.log'

function Write-Log($message) {
    "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $message" |
        Out-File -FilePath $logFile -Append -Encoding utf8
}

function Get-ProductName {
    try {
        $pkg = Get-Content (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($pkg.productName) { return $pkg.productName }
    } catch { }
    return 'LiveMatches'
}

function Test-AppUp {
    # A TCP probe, because a failing HTTP call burns its whole timeout and the
    # wait loop below would then take minutes instead of seconds.
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $wait = $client.BeginConnect('127.0.0.1', [int]$port, $null, $null)
        if (-not $wait.AsyncWaitHandle.WaitOne(250)) { return $false }
        $client.EndConnect($wait)
        return $client.Connected
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Show-Failure($message) {
    Write-Log "FAILED: $message"
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show(
            "$message`r`n`r`nDetails: $logFile", (Get-ProductName), 'OK', 'Error') | Out-Null
    } catch {
        # No desktop to show a dialog on; the log above is the record.
    }
}

function Find-Browser {
    # A Chromium browser gives us --app, which drops the address bar and tabs.
    $candidates = @(
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )
    foreach ($path in $candidates) {
        if ($path -and (Test-Path $path)) { return $path }
    }
    return $null
}

try {
    Write-Log "launch: root=$root port=$port"

    # 1. Build the UI if this is the first run. The server only serves the app
    #    when web/dist exists.
    if (-not (Test-Path (Join-Path $root 'web\dist\index.html'))) {
        Write-Log 'building the UI (first run)'
        Push-Location $root
        try {
            if (-not (Test-Path (Join-Path $root 'node_modules'))) {
                & npm install --no-fund --no-audit | Out-Null
            }
            & npm run build | Out-Null
        } finally {
            Pop-Location
        }
    }
    if (-not (Test-Path (Join-Path $root 'web\dist\index.html'))) {
        Show-Failure "Could not build the app. Run 'npm run build' in $root to see the error."
        exit 1
    }

    # 2. Start the server, unless one is already answering on this port.
    $server = $null
    if (Test-AppUp) {
        Write-Log 'a server is already answering on this port; leaving it alone'
    } else {
        # The page polls every 15s while it is open, so this is what makes the
        # server go away after the window is closed - no process tracking, and
        # it works whichever browser opens it.
        $env:EXIT_WHEN_IDLE_MS = '120000'

        # -NoNewWindow, not -WindowStyle: redirection is incompatible with
        # -WindowStyle, and without redirection a failing server dies silently.
        # The parent window is already hidden, so nothing shows either way.
        $server = Start-Process -FilePath 'node' -ArgumentList 'src/index.js' `
            -WorkingDirectory (Join-Path $root 'server') -NoNewWindow -PassThru `
            -RedirectStandardOutput (Join-Path $logDir 'server.out.log') `
            -RedirectStandardError (Join-Path $logDir 'server.err.log')
        Write-Log "started server pid=$($server.Id)"
        for ($i = 0; $i -lt 60; $i++) {
            if (Test-AppUp) { break }
            if ($server.HasExited) {
                Write-Log "server exited early with code $($server.ExitCode)"
                break
            }
            Start-Sleep -Milliseconds 250
        }
        Write-Log "server reachable: $(Test-AppUp)"
    }
    if (-not (Test-AppUp)) {
        if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force }
        $why = Get-Content (Join-Path $logDir 'server.err.log') -Tail 3 -ErrorAction SilentlyContinue
        Show-Failure "The server did not start on port $port.`r`n$($why -join "`r`n")"
        exit 1
    }

    # 3. Open the window. The private profile directory matters: without it a
    #    running browser absorbs the request and returns immediately, so we
    #    would have nothing to wait on in step 4.
    # 3. Open the window and get out of the way.
    #
    # Deliberately no process tracking: Chromium hands the window to a second
    # process and the one we spawn exits immediately, so waiting on that PID
    # would tear the server down seconds after start. The server retires itself
    # instead, once the page stops polling it.
    $browser = Find-Browser
    if ($browser) {
        Start-Process -FilePath $browser -ArgumentList @("--app=$url", '--window-size=1340,900') | Out-Null
        Write-Log "opened $(Split-Path -Leaf $browser) as an app window"
    } else {
        Start-Process $url | Out-Null
        Write-Log 'no Chromium browser found; opened the default browser instead'
    }

    if ($server) {
        Write-Log 'launcher done; the server will exit on its own once the window is closed'
    } else {
        Write-Log 'window opened against an existing server; nothing to manage'
    }
} catch {
    Show-Failure "Launch failed: $($_.Exception.Message)"
    exit 1
}

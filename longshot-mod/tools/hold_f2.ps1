# Holds F2 (the test copy's fast-forward key) while the scenario's log says "leak-test: FF-ON", lets go at "FF-OFF";
# always lets go at the end. Only while the test game's window is in front (Longshot ignores F2 otherwise).
param([string]$Log, [switch]$FromEnd)   # (-FromEnd: a game kept open by --keep, its log already holds an earlier run's marks)
Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra); [DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);'
function Show-Game { $g = Get-Process -Name 'longshot-game*' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($g) { (New-Object -ComObject WScript.Shell).AppActivate($g.Id) | Out-Null; Start-Sleep -Milliseconds 400; Write-Output "$(Get-Date -f HH:mm:ss) brought the test game to the front" } }
function Test-GameInFront { $p = 0; [W.K]::GetWindowThreadProcessId([W.K]::GetForegroundWindow(), [ref]$p) | Out-Null; $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName; return ($n -like 'longshot-game*') }
$VK = 0x71; $held = $false; $pos = 0
function Set-F2([bool]$down) { [W.K]::keybd_event($VK, 0x3C, $(if ($down) {0} else {2}), [System.UIntPtr]::Zero); $script:held = $down; Write-Output "$(Get-Date -f HH:mm:ss) F2 $(if ($down) {'held'} else {'let go'})" }
$want = $false; $told = $false
try {
  while (-not (Test-Path $Log)) { Start-Sleep -Milliseconds 500 }
  if ($FromEnd) { $pos = (Get-Item $Log).Length }
  while ($true) {
    $fs = [IO.File]::Open($Log, 'Open', 'Read', 'ReadWrite,Delete'); if ($fs.Length -lt $pos) { $pos = 0 }; $fs.Seek($pos, 'Begin') | Out-Null
    $sr = New-Object IO.StreamReader($fs); $text = $sr.ReadToEnd(); $pos = $fs.Position; $sr.Close()
    foreach ($line in $text -split "`n") {
      if ($line -match 'leak-test: FF-ON') { $want = $true }
      elseif ($line -match 'leak-test: FF-OFF') { $want = $false; if ($held) { Set-F2 $false } }
      elseif ($line -match 'leak-test: end|SCN .* (PASS|FAIL)') { throw 'done' }
    }
    # (wanted and not in front: try to bring it forward, and hold F2 again once it is; a skip is said once)
    if ($want) {
      if (-not (Test-GameInFront)) { Show-Game }
      if (Test-GameInFront) { if ($held) { [W.K]::keybd_event($VK, 0x3C, 0, [System.UIntPtr]::Zero) } else { Set-F2 $true; $told = $false } }
      elseif ($held) { Set-F2 $false; Write-Output "  (the game left the front: F2 held again when it is back)" }
      elseif (-not $told) { Write-Output "$(Get-Date -f HH:mm:ss) waiting for the game to be in front"; $told = $true }
    }
    Start-Sleep -Milliseconds 200
  }
} catch { Write-Output "stop: $_" } finally { [W.K]::keybd_event($VK, 0x3C, 2, [System.UIntPtr]::Zero); Write-Output "F2 released" }

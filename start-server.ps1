# YM Music server launcher — 開機自動啟動（冪等：已在跑就不重複開）
$existing = Get-NetTCPConnection -LocalPort 8777 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Write-Output "already listening on 8777"
} else {
  Start-Process -FilePath node -ArgumentList 'server.js' -WorkingDirectory 'C:\Users\jerry\.openclaw\workspace\yt-music-clone' -WindowStyle Hidden
  Write-Output "started YM Music server (hidden)"
}

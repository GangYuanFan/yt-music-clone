# DEBT.md — 取巧帳本

## DEBT-001：對外公開前無認證（deferred）
- 現況：server 綁 0.0.0.0 無任何 auth，僅供內網/Tailscale。
- 償還時機：上 Tailscale Funnel 或 Cloudflare Tunnel 之前，必須加 shared-secret token（中間件一層）。

## DEBT-002：music.search 歌曲項 duration 為空（cosmetic）
- v18 MusicResponsiveListItem 的 song 項不帶 duration；video 項有。
- 暫時顯示空字串；U7 打磨時若仍缺再補（如需時以 yt.search 交插）。

## 教訓（debug 過程）
- youtubei.js v18 匯出是 `Innertube`（非 `Client`）；music.search 結構為 `contents[].contents[]` + `id`/`item_type`/`artists[]`，與舊文件不符，動手前先 probe。
- v18.3.0 把 Node 平台的 `eval` 接到丟例外的 stub，decipher 會炸「provide your own JavaScript evaluator」；官方修法：`Platform.shim.eval = async (data) => new Function(data.output)();`（ytjs.dev docs）。已寫進 server.js 頂部。
- Windows 重啟 node server：舊程序 kill 後 port 短暫未釋放，立即重啟會 EADDRINUSE；且 kill shell 不一定殺到 node 子程序（要 taskkill /PID 或等它自亡）。先 netstat 確認 LISTENING 淨空再起。

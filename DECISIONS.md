# DECISIONS.md

## D1 資料/音源：youtubei.js @ Node 後端
- 決策：youtubei.js v18.3.0（npm，LuanRT/YouTube.js）在 Node 端代理 InnerTube。
- 替代：官方 Data API（拿不到熱門歌單/歌詞）、ytmusicapi+Python（架構重）。
- 理由：免 key、曲庫全、含 YouTube Music 端點；庫活躍（2026-10 仍在更新）。
- 風險：非官方端點隨 YT 改版失效 → 升版修復（ADR-001）。
- 佐證 log：`npm view youtubei.js` → version 18.3.0, modified 2026-10-23。

## D2 歌詞：lrclib.net
- 決策：lrclib 公開 API，取 synced LRC。
- 替代：Genius（無時間軸）、Musixmatch（要 key）。
- 風險：冷門曲可能無同步歌詞 → fallback 純文字歌詞或隱藏歌詞頁。

## D3 前端零打包器（ponytail: Stdlib）
- 決策：原生 ES modules + 單支 CSS，不引 Vite/React。
- 理由：YAGNI；頁面數少，原生夠用，少一整條工具鏈。

## D4 後端零框架（ponytail: Stdlib）
- 決策：node:http 手寫路由+靜態服務，不用 Express。
- 理由：U1 只有 health + 靜態；等 /api 端點變多仍可控。

## D5 部署：0.0.0.0:8777（老闆指示）
- 決策：綁 0.0.0.0:8777（netstat 確認 8777/8123/8899/7391 皆空，擇 8777）。
- 用途：Tailscale VPN 驗證 → 未來 Funnel/Cloudflare Tunnel 給特斯拉車機。
- 風險：特斯拉瀏覽器 autoplay 政策未知 → 設計為「點一下開始播放」；Funnel/CF 自動解 HTTPS 問題。
- 緩解：對外前加存取 token（DEBT-001）。

## D6 歌詞頁 = 卡拉OK導向（老闆指示）
- 決策：U6 大字逐行同步高亮，車機遠距可讀。

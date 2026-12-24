# ARCHITECTURE.md — YT Music Clone (web)

## 目標
網頁版 YT Music 克隆（個人使用）：熱門推薦、搜尋、收藏歌單、同步歌詞、YT Music 風格 UI。

## 技術路線（ADR-001，已核准）
- **資料/音源**：YouTube.js（youtubei.js）走 InnerTube 非官方端點，**在 Node 後端後端執行**（瀏覽器直連會被 CORS 擋）。
- **播放（ADR-002 修訂）**：後端抽**純音訊流**（youtubei.js decipher），經本機 `/api/stream` 代理（含 Range 轉發，可 seek），前端 `<audio>` 播放。**不用 IFrame Player** — 特斯拉行駛中禁影片，介面不留任何 video 元素。
- **歌詞**：lrclib.net 公開 API（免 key、帶時間軸），卡拉OK動態歌詞為核心功能。
- **部署**：本機 Windows，單一 Node 程序，**綁 0.0.0.0** 於空閒 port（U1 定案），供 Tailscale VPN 連入；未來經 Tailscale Funnel 或 Cloudflare Tunnel（自動 HTTPS）給特斯拉車機瀏覽器用。對外前需加簡單存取 token（見 DEBT-001）。

## 元件圖
```
瀏覽器 SPA (靜態: index.html + js)
  │  fetch /api/*
  ▼
Node Server (Express + youtubei.js + fetch)
  ├─ GET /api/home        → YT Music 熱門/探索清單 (yt.js Music bot)
  ├─ GET /api/search?q=   → 歌曲/影片搜尋
  ├─ GET /api/related?id= → 相關歌曲 (自動續播用)
  ├─ GET /api/lyrics? artist&track → lrclib 同步歌詞
  └─ 靜態檔案服務
播放: 前端載入 IFrame Player (youtube.com/embed)，YT 管音訊串流
```

## 關鍵資料路徑
1. 播放鏈：搜尋結果 → videoId → `/api/stream?videoId=`（後端 InnerTube 取音訊 URL + 代理）→ `<audio>` 播放 → currentTime 驅動歌詞高亮。
2. 歌詞鏈：歌名+歌手 → lrclib /api/search → synced lyrics (LRC) → 依 currentTime 標記行。
3. 收藏：localStorage（歌單 CRUD，metadata 存 videoId/title/artist/thumb）。

## Context Control（最小上下文集）
- 必讀：本檔、AI_RULES.md、DECISIONS.md、PROGRESS.md
- 忽略：workspace 其他專案、skills 目錄、memory 歷史日誌

## Phase 5 綜合驗證計畫
1. API 層：curl /api/home、/api/search、/api/lyrics 各回傳有效 JSON（200 + 欄位齊）。
2. UI 手動清單：熱門推薦可瀏覽、搜尋可播、加收藏/拔收藏、歌詞同步滾動、換歌後狀態正確。
3. 回歸：每次新 unit 不得破壞前序 unit（逐項重測 PROGRESS.md 清單）。

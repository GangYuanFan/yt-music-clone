# YM Music 🎵

自架版 YouTube Music 風格網頁音樂播放器 — 為車內（特斯拉瀏覽器）與手機打造的純音訊串流 Web App。

![version](https://img.shields.io/badge/version-1.0.0-red) ![node](https://img.shields.io/badge/node-%E2%89%A518-green)

## 特色 ✨

- **純音訊播放** — 無 iframe、無影片，行駛中特斯拉不被封鎖
- **全螢幕播放詳細頁** — 半透明專輯封面 + 動態歌詞疊層、漸進縮放開合動畫
- **卡拉OK同步歌詞** — LRCLIB 逐句高亮、自動置中捲動、點句跳轉、rAF 逐幀精準同步（+0.35s 人體感知提前量）、簡體自動轉台灣繁體（OpenCC）
- **完整播放控制** — 播放/暫停、上一首/下一首、隨機、三段循環（關→全部→單曲）、拖曳進度
- **智慧推薦首頁** — YT Music 式橫滑封面卡片列；13 主題池隨機組合 + 依真實日期的節慶區塊（聖誕/跨年/新年/情人節/夏日…）+ 個人常聽統計，每次回首頁都有新鮮感
- **快進串流引擎** — innertube 直連解析 + 1MB 分塊邊下邊播，yt-dlp 磁碟快取為備援；首次播放 ~1.7 秒內出聲，重播秒開；精確 Content-Range（iOS/Safari 相容）
- **手機/車機響應式** — 直向版面、觸控優化、safe-area 支援

## 快速開始 🚀

```bash
npm install
npm start          # http://0.0.0.0:8777
```

需要網際網路（YouTube + LRCLIB + OpenCC 資料）。音源會快取在 `cache/`，播放統計存於 `data/plays.json`。

## 對外曝光（Tailscale Funnel）

```bash
tailscale funnel --bg 8777
```

取得固定 HTTPS 網址（`https://<host>.<tailnet>.ts.net/`），特斯拉/手機瀏覽器直接開即可。

## 架構 🏗️

```
server.js        Node stdlib http server（零框架）
├─ /api/search   YouTube Music 搜尋（youtubei.js）
├─ /api/stream   音訊串流：innertube 分塊下載→磁碟快取→Range 服務
├─ /api/lyrics   LRCLIB 歌詞（LRC 同步+純文字，簡轉繁、歌手驗證防錯歌）
├─ /api/home     動態推薦（季節/主題池/常聽統計，30 分 TTL + ?fresh=1 強制重洗）
├─ /api/plays    播放次數統計
public/
├─ index.html    全螢幕播放器 + SVG 按鍵
├─ app.js        佇列/隨機/循環/歌詞引擎
└─ style.css     暗色主題 + 響應式
```

## 開發筆記（血淚教訓）📝

- **googlevideo 2026 防護**：mid-file Range / open-ended Range / >1MB chunk 全部 403（SABR/PO-token gating）→ 需分塊循序下載，無法直接代理 Range
- **iOS/Safari 相容**：Content-Range 總長度不可用 `*`，必須精確檔案大小，否則 `NotSupportedError` 拒播
- **mp4 moov 位置**：YouTube itag 140 的 m4a moov 在檔頭，邊下邊播可行

## License

MIT

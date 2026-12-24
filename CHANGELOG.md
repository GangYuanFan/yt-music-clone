# Changelog — YM Music (yt-music-clone)

## v1.0.0 — 2026-12-24 🎄 首個正式版

從零到能開車聽歌的一日衝刺版。

### Added
- 純音訊播放引擎（無 iframe/影片，特斯拉行駛中可用）
- YouTube Music 搜尋與點播（youtubei.js / Innertube）
- 全螢幕播放詳細頁：半透明專輯圖 + 動態歌詞疊層、漸進縮放開合動畫
- 播放控制：播放/暫停、上一首/下一首、隨機、三段循環、可點擊進度條
- 卡拉OK動態歌詞：LRCLIB 同步歌詞、逐句高亮置中捲動、點句跳轉、rAF 精準同步
- 歌詞簡體自動轉台灣繁體（OpenCC cn→twp），並驗證歌手相符避免錯歌詞
- 動態推薦首頁：YT Music 式橫滑卡片列、13 主題池隨機組合、季節/節慶區塊（聖誕/跨年/新年/情人節/夏日）、個人常聽統計、30 分鐘 TTL + `?fresh=1` 重洗
- 串流引擎：innertube 直連 + 1MB 分塊邊下邊播（yt-dlp 磁碟快取備援）、精確 Content-Range、失敗自動重試與壞檔清理
- Tailscale Funnel 固定網址對外（`tailscale funnel --bg 8777`）
- 手機/車機響應式版面與長歌名截斷

### Fixed
- iOS/Safari `NotSupportedError`：Content-Range 一律回精確總長度（不接受 `*`）
- googlevideo 2026 防護（mid-file/open-ended Range、>1MB chunk 403）改分塊循序繞行
- 長音樂（2 小時級）載入慢：移除重複 metadata 解析、下載失敗重試 5 次
- 歌詞搜尋對錯歌：標題拆分「歌手 - 歌名」+ 歌手驗證
- 手機版面爆版：完整響應式 + 資源版本號防舊快取

### Performance
- 首次播放 ~1.7 秒內出聲；快取重播秒開；3MB 分塊僅需 ~0.14 秒

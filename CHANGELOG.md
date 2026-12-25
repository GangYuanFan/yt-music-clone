# Changelog — YM Music (yt-music-clone)

## v1.3.1 — 2026-12-25 🎧 背景播放 + 背景預載 + 0 秒起播修復

### Added
- 🎧 背景播放：Media Session API — 鎖定畫面/控制中心顯示歌名+專輯圖，可直接按上一首/下一首/播放暫停/拖進度
- ⚡ 背景預載：新增 `/api/prefetch` — 播放第 N 首時伺服器已在背景把下一首抓進快取，切歌秒播

### Fixed
- 0 秒不播、要拖 slider 才開始：串流原本在檔案只有幾 bytes 時就開始回應 → 播放器緩衝枯乾卡在 0:00；改為等前 256KB 進快取才開始回應串流（Safari 的小探測 bytes=0-1 維持快速回應）

## v1.3.0 — 2026-12-25 🧠 個人化推薦學習系統

### Added
- 🧠 推薦系統會學習：從收聽紀錄算出最愛歌手（播放次數 × 近期衰減，近期權重高）→ 首頁新增「🎯 因為你常聽 X」區塊，推薦該歌手你還沒聽過的作品
- 探索平衡：個人化區塊出現時，隨機主題探索自動縮減（新鮮感 + 熟悉感並存）
- 🌐 多服務 Tailscale Funnel：443 → YM Music、8443 → E 槽 NAS、10000 → C 槽 NAS（外部實測 200）

## v1.2.3 — 2026-12-25 👆 播放列加高 + 點歌直進播放頁

### Changed
- 底部播放列加高（留白 12px、播放鍵 48px/46px、進度條加粗），更好點更好拖
- **點任何歌曲卡片/搜尋結果 → 直接展開全螢幕播放詳細頁**（直覺流程，不用再點底部條；⌄ 可收合回歌單）

## v1.2.2 — 2026-12-25 🛟 下載引擎韌性：filesize 未知救援 + 串流不斷電

### Fixed
- YouTube 收緊 SABR：innertube 回應不再提供 `filesize` → 下載迴圈整段被跳過、默默留下 0-byte 空檔、未快取歌曲全部秒回「下載失敗」
- 修法：filesize 缺失時先用 `Range: bytes=0-1` 探測真實總長；仍拿不到 → 自動降級 yt-dlp 備援；下載完成驗證檔案非空
- 串流播到一半無聲：innertube 分塊下載瞬斷導致串流截斷 → 每塊 15s timeout + 重試 3 次，單塊瞬斷自癒不再斷電
- 歌詞版本標籤去重：多個同名候選顯示「原版/原版 2/原版 3」不再全部都叫原版

### Verified
- 可愛女人 → `206 bytes 0-1/3871541` ✅；痴情玫瑰花 → 4,481,987 bytes 完整下載 2 秒完成 ✅（修復前皆中途斷電/失敗）

## v1.2.1 — 2026-12-25 🎤 歌詞版本切換 + 自動換來源

### Added
- 🎤 歌詞版本切換：同名歌有多個官方版本（原版/合唱版/粵語版）時，歌詞區頂部出現版本膠囊，點擊即切換；選擇記住（server 端，跨裝置）
- 📡 `/api/trackinfo`：以 videoId 向 YouTube Music 取得真實 title/artist/duration，救援 home feed 髒資料（空歌手、羅馬拚音、黏標題）
- 🛟 播放自動換來源：音訊載入失敗時自動搜尋同首歌其他上傳版本並改播（逐個嘗試、跳過已失敗來源），被 YouTube 鎖死的歌不再卡死

### Fixed
- 歌詞錯配（LEMONADE/甲乙丙丁）：加入**歌曲長度比對**（±8s）＋歌名長度比閾值（0.7）＋無歌手無長度時寧可不給，不猜
- 長歌下載無聲吊死：innertube 分塊加 15s timeout，失敗快速降級 yt-dlp；首次播放等待上限 30s→60s
- 0-byte 損壞快取檔導致下載互相卡死：載入前自動清理
- innertube 下載引擎 `createWriteStream` 未定義（一直默默退回 yt-dlp）

### Performance
- 首頁多裝置提速：搜尋 6h 快取、403 退避重試、重建佇列共用、stale-while-revalidate（3 台同時刷新 4ms；冷建 1.6s/9 區塊）

## v1.2.0 — 2026-12-25 🚀 播放列固定 + 一鍵投放 + 多裝置提速

### Added
- 📌 底部「正在播放」進度列改 position:fixed — 永遠釘在畫面下方，捲到哪都看得到
- ✋ 全部進度條支援拖曳滑移（Pointer Events：按住拖曳即時預覽、放手才跳轉），觸控不捲頁
- 🔊 輸出裝置改一鍵直呼系統選單：remote.prompt() → Cast SDK requestSession 自動降級 → 失敗原因以 toast 顯示（不再無聲無息）

### Performance
- 推薦頁多裝置提速：搜尋結果 6 小時快取、403 退避重試、舊快取兜底、重建佇列全裝置共用、stale-while-revalidate（3 台裝置同時刷新 4ms 秒回；冷建 1.6s/9 區塊）
- 區塊並行抓取（併發 2，避開 YouTube 突發 403 限流）

### Fixed
- iOS 主喇叭路由（移除會切換通話模式的麥克風探測，避免聲音跑進聽筒）
- `audio.remote.prompt()` 的 NotSupportedError 處理：自動改走 Cast SDK 選擇器

## v1.1.0 — 2026-12-25 🎧 輸出裝置 + 收藏 + 雙頁面推薦

### Added
- 🔊 輸出裝置選擇器（播放詳細頁右上角）：本機喇叭/藍芽裝置切換（setSinkId）、Google Cast／遠端播放裝置（iOS Chrome 原生選擇視窗、桌機 Cast SDK 備援）、點外部自動關閉、無藍芽不佔位
- 💛 收藏歌曲：播放頁精緻愛心按鈕（彈跳動畫）、收藏歌單頁（localStorage、可移除、收藏連成佇列）
- 🍔 手機版漢堡選單：側欄滑出式（首頁/熱門/收藏），平板桌面維持常駐側欄
- 📈 首頁 vs 熱門推薦分頁：首頁＝個人化（常聽+節慶+隨機主題池）、熱門＝純排行榜（華語/西洋/K-POP/日語/新歌/發燒），各自獨立快取
- 📺 Chromecast 整合：Remote Playback API 優先（iOS Chrome 原生選擇器）→ Cast Web SDK 備援（Default Media Receiver）→ 平台指引

### Fixed
- iPhone 主喇叭正確路由（移除會觸發通話模式的麥克風探測）
- 歌詞錯配（甲乙丙丁抓到同名他版）：移除不驗歌手的寬鬆查詢
- Cast 錯誤無聲吞掉：prompt 失敗原因直接顯示在面板
- `artist=undefined` 歌詞請求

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

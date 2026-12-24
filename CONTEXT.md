# CONTEXT.md — 詞彙表

- **Track**：一首可播放的曲子（videoId + title + author + duration + thumb）。
- **Song**：YT Music 認定的正式歌曲實體（有 album/artist metadata，歌詞匹配優先用它）。
- **Home / 熱門推薦**：YT Music 首頁的 mood/radio/清單卡片資料。
- **Queue**：當前播放序列（前端狀態）。
- **Library / 收藏**：使用者存起的 Track 集合（localStorage）。
- **Synced lyrics**：帶毫秒時間軸的 LRC 歌詞，可隨播放進度滾動。
- **InnerTube**：YouTube 內部 API（youtubei），youtubei.js 封裝之。

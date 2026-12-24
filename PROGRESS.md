# PROGRESS.md

| Unit | 內容 | 狀態 | 測試日 | 證據 |
|---|---|---|---|---|
| U1 | 腳手架：node:http server 0.0.0.0:8777 + 靜態殼 + portal | ✅ PASS | 2026-12-24 | /api/health → {"ok":true,...,uptime:2.08}；/ → 200 text/html；npm install code 0 |
| U2 | 搜尋 + 點擊播放 | ✅ PASS（搜尋層；IFrame 播放被 ADR-002 淘汰） | 2026-12-24 | /api/search?q=周杰倫 晴天 → count:8，首筆 {videoId:SJKoWAd5ySo, title:晴天, author:周杰倫} |
| U3 | 純音訊播放引擎（ADR-002） | ✅ PASS（API+引擎層） | 2026-12-24 | /api/stream?videoId=SJKoWAd5ySo + Range → 206 audio/mp4（65536/4367229 bytes）；前端 <audio> + 播放/暫停/進度/seek |
| U4 | 熱門推薦（YT Music home） | ⬜ | | |
| U5 | 收藏歌單（localStorage） | ⬜ | | |
| U6 | 卡拉OK歌詞（lrclib 同步高亮） | ⬜ | | |
| U7 | 打磨（hover/mini player/responsive） | ⬜ | | |

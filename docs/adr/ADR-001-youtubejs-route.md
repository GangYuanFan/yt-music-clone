# ADR-001：資料與音源走 YouTube.js（InnerTube）路線

- 日期：2026-12-24
- 狀態：已核准（Jerry 選方案 A）

## 決策
用 youtubei.js 在 Node 後端代理 InnerTube，播放用官方 IFrame Player，歌詞用 lrclib.net。

## 替代方案
- B 官方 YouTube Data API v3：穩但需 key、拿不到 mood/熱門歌單與歌詞 → 否決。
- C ytmusicapi + Python 後端：資料最像本尊但多一個執行環境、架構最重 → 否決。

## 後果 / 風險
- 非官方端點，YT 改版可能失效；緩解：youtubei.js 社群更新快，失效即升版修復。
- 個人使用用途，部署於內網，不對外提供服務。

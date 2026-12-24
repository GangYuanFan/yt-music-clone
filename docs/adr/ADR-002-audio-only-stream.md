# ADR-002：播放改為純音訊流代理（棄用 IFrame Player）

- 日期：2026-12-24
- 狀態：已核准（Jerry 指示）

## 背景
主要使用場景是特斯拉車機瀏覽器；行駛中系統禁止影片播放。U2 的 IFrame embed 含 video 元素，行駛中會被封鎖，且不符合「卡拉OK web」定位。

## 決策
- 後端以 youtubei.js 取得**純音訊**格式 URL（decipher 後），Node 代理 `/api/stream?videoId=`，轉發 Range 實現 seek。
- 前端 `<audio>` 播放，畫面主體為卡拉OK動態歌詞。

## 替代方案
- 隱藏 IFrame（1x1）：仍是 video 元素，特斯拉行駛中照樣擋；且 YT 偵測隱藏播放器可能拒播 → 否決。

## 後果 / 風險
- 音訊流經伺服器轉發，佔本機上傳頻寬（128k m4a ≈ 1MB/min，可接受）。
- 非官方取流，YT 改版需修（同 ADR-001）。
- 特斯拉瀏覽器對 http 音訊播放待實測；上 Funnel/CF Tunnel 後為 https，風險更低。

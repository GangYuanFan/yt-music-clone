# AI_RULES.md — YT Music Clone

## 規範
1. 純 ESM（"type":"module"），Node 24。
2. 前端不打包器（ponytail: 原生 ES modules），CSS 一支暗色主題檔。
3. 後端只做三件事：InnerTube 代理、lrclib 代理、靜態服務。業務邏輯（queue/收藏/歌詞標記）全在前端。
4. 禁止：任何 API key / token 寫進 code；前端直呼 youtubei.com 端點（CORS）；**前端不得出現 video 元素 / iframe 播放器**（車用純音訊）；音訊流一律經本機 /api/stream 代理，不把 googlevideo URL 直接暴露給前端。
5. 錯誤處理：所有 /api 端點回 JSON 錯誤（{error}），不裸拋 500。
6. 測試：每 unit 用 curl/瀏覽器實測，PASS 才進 PROGRESS.md。

## 禁區
- 不碰系統其他排程、不動 FB 任務。
- 只在本專案資料夾內寫檔。

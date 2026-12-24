# Phase 1.4 Sign-off Blueprint — YT Music Clone

## Scope
個人用網頁版 YT Music 克隆：熱門推薦、搜尋、收藏歌單、同步歌詞、YT Music 暗色風格 UI。

## 不做（YAGNI）
登入/帳號、多使用者、上傳、離線快取、行動 App、對外部署。

## Units（Phase 3 微提交順序）
1. U1 腳手架：Node server 起動（綁 0.0.0.0 空閒 port）+ 靜態殼 + portal 開通。
2. U2 搜尋：/api/search + 結果列表（播放路線依 ADR-002 重做至 U3）。
3. U3 純音訊播放引擎（ADR-002）：/api/stream 代理（Range 可 seek）+ <audio> + 播放/暫停/進度條。無任何 video 元素。
4. U4 卡拉OK動態歌詞：/api/lyrics + 大字逐行同步高亮（核心功能，提前）。
5. U5 熱門推薦：/api/home（YT Music 首頁清單）+ 首頁 UI。
6. U6 收藏歌單：localStorage + 加入/移除 + Library 頁。
7. U7 打磨：卡片 hover、自動續播/Queue、responsive、錯誤提示 toast。

## Phase 5 驗證
詳見 ARCHITECTURE.md「Phase 5 綜合驗證計畫」（API curl 三連 + UI 手動清單 + 回歸）。

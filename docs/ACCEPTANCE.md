# 驗收帳本

| 代號 | 階段 | 類型 | 狀態 | 證據 | 日期 | 決定者 |
|---|---|---|---|---|---|---|
| ACC-A1-001 | A1 | blocking | passed | 使用者確認已在 Chrome 152 載入未封裝擴充功能；由側邊面板輸入 `460733` 後可開啟 `https://nhentai.net/g/460733/`。此前 Computer Use 的內部頁面限制不影響此使用者實機確認。 | 2026-09-10 | 使用者 |
| ACC-A2-001 | A2 | non-blocking | pending | SUP-A2-001；待依 REQ-013 核對可存取案例的來源標題與作者／社團 |  |  |
| ACC-F1-001 | F1 | blocking | superseded | 2026-09-12 修訂 5 已取消 DLsite 目標；歷史 FAIL 保留，但不再要求 Probe 0.2.0 重測 | 2026-09-12 | 範圍變更 |
| ACC-V2-001 | V2 | blocking | failed | 10 筆留置樣本僅 1 筆取得具來源中文別名，首次取得率 10%，0 次已知誤配；未達 8/10 門檻 | 2026-09-12 | Codex 實測，待使用者決策 |
| ACC-I2-001 | I2 | non-blocking | passed | v0.4.0 adapter、批次訊息 schema、輸入驗證、搜尋連結、manifest 與無障礙測試通過；離線翻譯及其測試已依修訂 10 移除；`npm run quality` 通過 | 2026-09-13 | Codex |
| ACC-A3-001 | A3 | non-blocking | superseded | 修訂 5 取消 DLsite 候選階段 | 2026-09-12 | 範圍變更 |
| ACC-A4-001 | A4 | non-blocking | superseded | 修訂 5 取消舊跨來源配對階段 | 2026-09-12 | 範圍變更 |
| ACC-A5-001 | A5 | non-blocking | superseded | 修訂 5 取消舊 DLsite 整合驗收；新實作另立 I2／A6 | 2026-09-12 | 範圍變更 |
| ACC-A6-001 | A6 | blocking | pending | 待使用者完成第一版整體操作驗收 |  |  |
| ACC-I2-002 | I2 | non-blocking | passed | v0.4.1 共用排程 20／10 次滑動窗口、計時器延遲、重啟與 429 冷卻、取消、儲存故障、查詢隔離、串流 UI、候選去重測試與完整品質閘門通過；模擬數據見 QUERY_PERFORMANCE.md，非實站驗收 | 2026-09-13 | Codex |
| ACC-TEXT-001 | A6 | non-blocking | passed | v0.5.0 混合輸入、候選核對／合併、訊息驗證、接續批次、取消、預算及原數字回歸；npm run quality 通過，55 個 JS 與七種違規 fixture。TEXT_SEARCH_VALIDATION.md | 2026-12-08 | Codex |
| ACC-TEXT-002 | A6 | non-blocking | passed | 虛構 metadata 瀏覽器預覽：1280／390／320 px 明暗、十筆混合、候選滑鼠／鍵盤選取、焦點、略過、錯誤與取消；等效 visual lint 0 findings／console 0。不取代實際 Chrome 擴充功能 | 2026-12-08 | Codex |
| ACC-TEXT-003 | A6 | blocking | pending | SUP-TEXT-001／002：真實來源正反例、合併正確率、實際 Chrome 長等待／Search API／worker 生命週期及整體操作。使用者範例本次三次搜尋均為 0，不是成功正例 |  |  |
| ACC-AUTHOR-001 | A6 | non-blocking | passed | v0.5.1 作者目錄、作者內加書名、第二頁／總請求上限、排名、完整目錄中不同標題排除及錯作者不得確認等固定測試；完整 npm run quality 通過 | 2026-12-09 | Codex |
| ACC-AUTHOR-002 | A6 | non-blocking | passed | 正式搜尋核心＋匿名 API：三位作者取得可核對作者候選；原四書名仍未確認，另已知正例自動確認來源並接續。僅證明已執行分支，不代表原需求找回率達標或 Chrome 端到端 | 2026-12-09 | Codex |

| ACC-FB-001 | A6 | non-blocking | failed | Facebook 固定 20 作品、60 情境已執行；作者＋名稱 0 自動確認，僅名稱只有 1 筆通過原作者＋標題核對，另有同名異作者與署名分類問題。格式重放 20/20 一致不代表找回品質通過；詳見 FB_CROSS_VALIDATION.md | 2026-12-09 | Codex |

只有使用者能把 blocking 項目設為 `waived`，並須記錄原因與日期。所有 pending 補驗仍須保留到 A6，不因階段技術 gate 通過而消失。

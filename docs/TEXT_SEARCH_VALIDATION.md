# v0.5.0 文字搜尋驗證（2026-12-08）

> 後續 v0.5.1 作者優先搜尋與四筆重測見 [AUTHOR_FIRST_VALIDATION.md](AUTHOR_FIRST_VALIDATION.md)；本頁保留 v0.5.0 的歷史證據。

本輪完成混合輸入、保守候選核對、版本合併、可接續批次與側邊面板介面。整體控制狀態只見 STAGE_STATE.yaml；本文件描述證據與實際限制，不代表 A6 accepted。

## 操作方式

重新載入 `E:\project\godNum` 的未封裝擴充功能，打開側邊面板。每行一筆，最多十筆，接受六位號碼、`[作者] 作品名稱` 或單作品名。純數字保留空白／逗號分隔。作者可以省略，英文名稱內的空白與逗號不拆筆。

搜尋明確且完整時自動接續；有歧義時在原結果卡選作品，或略過。其他筆繼續處理。確認同作的版本合併列出語言、頁數、標題及來源；核對證據可展開。手動來源標示「已選定」。取消或關閉面板停止剩餘工作，重新打開不保存輸入／結果。

## 離線品質

- `npm test` 通過：原數字流程、訊息來源、限流、串流與新增文字測試。
- `npm run quality` 通過：55 個 src／test／probe JavaScript 檔案的語法、manifest／CSP／權限、禁止 API、完整測試及既有效能基線；七種違規 fixture 均被拒絕。
- 新增 `test/nhentai/text-lookup.test.mjs`：1／10／11 筆、英文空白逗號、作者可選、引號／重複／長度、卷次／同名／作者衝突、無共同證據、頁數與鏈式誤合併、完整／截斷／未知分頁、關鍵字備援、請求上限、選取／連點／取消／錯誤隔離。
- 擴充 worker 模擬整合：等待候選時後續數字完成；不在所有待選結束前發 DONE；無效／錯批次／未列候選不能接續，null 訊息不使 listener 當機。

上述為離線固定資料與模擬時鐘，不是實站命中率、實機效能或 Chrome 114 生命週期保證。

## 官方 API 契約與實站查詢

起初 sandbox 中無法解析主機、web 工具無法開文件；之後經正常網路權限讀取官方 `https://nhentai.net/api/v2/openapi.json`，未繞過驗證／存取控制。摘錄見 [api-contract.json](evidence/text-search/api-contract.json)。

- 搜尋是公開、可匿名；`num_pages` 為必要分頁欄位，`total` 可選且可為 null；搜尋項目含 id／english_title／可選 japanese_title／num_pages。
- 匿名搜尋 10 次／分鐘／IP，gallery 20 次／分鐘／IP，既有全域 3.1 秒及搜尋 6.1 秒排程維持；429／503 依 Retry-After 與至少 61 秒冷卻。
- 使用者提供範例的作者＋作品名、作品名片語、作品名關鍵字三次查詢，均 HTTP 200、result 0、num_pages 0、total 0。三次互隔超過 6.1 秒；僅請求 JSON 書目摘要，沒有下載圖像或作品內容。
- [作者＋名稱](evidence/text-search/live-search.json)、[名稱片語](evidence/text-search/live-title-fallback.json)、[名稱關鍵字](evidence/text-search/live-keyword-fallback.json) 證據僅保存狀態、數量與欄位檢查，不保存真實 query URL／標題／作者／gallery ID／Cookie。這只證明端點正常及該範例本次未找到，不是成功正例或擴充功能端到端驗收。

## 後續四筆使用者案例實測

以正式 text session 與限流 scheduler 直接連線公開書目 API，無手動選取、無 AI 別名推測，結果如下；案例序號對應使用者本次輸入順序，真實輸入及候選明細不持久化。

| 案例 | 結果 | 摘要候選數 | 已確認對應 |
| --- | --- | --- | --- |
| 1 | 未找到 | 0 | 0 |
| 2 | 待選，前五筆完整資料未通過核對 | 15 | 0 |
| 3 | 待選，前五筆完整資料未通過核對 | 8 | 0 |
| 4 | 待選，搜尋截斷且前五筆未通過核對 | 25（本頁） | 0 |

合計 23 次請求（8 搜尋／15 gallery），沒有 401／403／429／503；各筆均未確認成功，已確認找回 0/4。候選只是關鍵字相關，不代表符合作者與作品；不能據此斷言全站未收錄。[去識別證據](evidence/text-search/live-four-cases.json)。Chrome runtime 端到端與真實正例驗收仍 pending。

## 瀏覽器介面與可用性

使用 frontend-design-codex：語意 CSS tokens、緊湊側邊面板、明暗配色、字級／間距／焦點與窄版排版。技能所列 shared visual runtime／參考檔未安裝，改以可用的 Browser Use 截圖及等效 DOM 檢查；檢查函式保留於 [visual-lint-function.txt](evidence/text-search/visual-lint-function.txt)。

使用 `tools/preview-server.mjs` 的本機 fixture 預覽，搭配真實產品 panel／text session 模組，但以虛構書目及 Chrome runtime 替身執行，不向來源網站送請求。預覽可用 `node tools/preview-server.mjs` 開啟 `http://127.0.0.1:8765/preview`；環境需允許本機 loopback。`?scheme=light`／`dark` 只在測試 harness 切換產品 media rule，不增加產品設定或複製色彩 tokens。

已觀察並保存：

- 四筆中同作自動合併、同名不同作者待選、長標題與單筆錯誤；待選時後續筆完成。
- 十筆混合包含數字與文字指向同一 gallery，卡片各自保留；十一筆在送出前被拒絕。
- 滑鼠與 Enter 選取後接續正確作者版本；移除候選後焦點回到該筆標題。核對證據可用 Enter 展開；略過後整批可完成。
- 取消恢復查詢按鈕並中斷其餘卡片；重載預覽清除輸入與結果。此項不代替真實 Chrome storage 稽核。
- 1280／390／320 CSS px 的明暗畫面均無水平溢位、低對比或小於 12px 的可見文字；console error／warn 0。第一輪發現品牌小字 10px，已改 12px，最終檢查為 0 findings。

[深色檢查](evidence/text-search/visual-lint.json)、[淺色檢查](evidence/text-search/visual-lint-light.json)、[操作紀錄](evidence/text-search/browser-checks.json)。此為局部視覺檢查，非完整 WCAG 認證。

| 證據 | 淺色 | 深色 |
| --- | --- | --- |
| 桌面 1280 px | [截圖](evidence/text-search/results-1280-light.jpg) | [截圖](evidence/text-search/results-1280-dark.jpg) |
| 窄版 390 px | [截圖](evidence/text-search/results-390-light.jpg) | [截圖](evidence/text-search/results-390-dark.jpg) |
| 窄版 320 px | [截圖](evidence/text-search/results-320-light.jpg) | [截圖](evidence/text-search/results-320-dark.jpg) |

手機尺寸只驗證排版，不新增行動擴充功能平台支援。實際 Chrome 側邊面板、Search API、新 Port 長等待、worker 重啟、來源正例與整體 A6 仍待 SUP-TEXT-001／002，不標記 accepted。

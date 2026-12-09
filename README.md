# God Number Lookup · v0.5.1 試用版

Chrome 側邊面板工具，可依作品號碼、作品名稱及選填作者查詢書目資料與通過同作核對的版本連結。使用封裝內 HTML／CSS／JavaScript，不需伺服器或 AI。

## 載入試用

1. 在 Chrome 開啟 `chrome://extensions`，啟用「開發人員模式」。
2. 按「載入未封裝項目」，選擇含 `manifest.json` 的資料夾。本機專案是 `E:\project\godNum`；若使用 ZIP，先解壓縮再選資料夾。
3. 已經載入舊版時，按擴充功能卡片的「重新載入」，確認版本為 **0.5.1**。
4. 從 Chrome 擴充功能選單開啟 **God Number Lookup**，側邊面板出現後即可查詢。

不需要執行 npm、啟動預覽伺服器或登入額外服務。最低 Chrome 114；實際使用版本仍需完成實機驗收。

## 輸入與結果

每行一筆，最多十筆。以下三種可以混合：

```text
405064
[Mikawaya] Seifuku Ura Omote
Seifuku Ura Omote
```

- 六位數字：取得對應作品資料。
- `[作者] 作品名稱`：先查作者作品，再依名稱縮小；必要時最多補查作者第二頁。
- 只有名稱：用名稱搜尋，再核對候選。純數字也保留原本的空白／逗號分隔方式。

資料明確時自動接續，名稱或作者不明確時列候選，按「選擇此作品」或「略過這筆」。其他筆會繼續查詢；「取消查詢」或關閉面板可停止剩餘工作。版本清單列出本次查到且核對通過的來源連結，不承諾找齊所有版本。

## 試用時可觀察

- 數字、有作者與無作者是否各自顯示正確結果。
- 等候候選時，其他筆是否繼續；選取／略過後是否正常結束。
- 取消後能否重新查詢，關閉重開是否沒有保留輸入與結果。
- 長標題、明暗模式、鍵盤操作與來源連結是否正常。

請求會依來源 API 限流等待，不要清除 `apiPacingV1` 來加速。工具只持久化兩個限流時間，不保存查詢／作品資料。來源若要求驗證、登入或年齡確認，由使用者在正常分頁處理。

## 驗證與限制

`npm test` 與 `npm run quality` 是開發檢查。固定資料、瀏覽器 fixture 與直接 API 機制測試通過，並不等於實際 Chrome 擴充功能整體驗收。英文出版名與站內標題不同時，可能只能列出作者候選或未找到；不會用猜測冒充同作。

詳細紀錄：[作者優先搜尋驗證](https://github.com/chouys00/godNum/blob/master/docs/AUTHOR_FIRST_VALIDATION.md)、[文字搜尋與畫面驗證](https://github.com/chouys00/godNum/blob/master/docs/TEXT_SEARCH_VALIDATION.md)、[補驗清單](https://github.com/chouys00/godNum/blob/master/docs/SUPPLEMENTAL_VALIDATION.md)。A6 完成前維持試用，未標記最終 accepted。

2026-12-09 的 Facebook 20 組交叉測試：作者＋名稱為 18 組待核對、2 組未找到，沒有自動確認；僅名稱自動完成 3 組，只有 1 組通過原作者與標題核對，另有同名異作者風險。試用請保留作者，並核對結果署名；待選不代表找到原作。完整結果見 [交叉測試紀錄](https://github.com/chouys00/godNum/blob/master/docs/FB_CROSS_VALIDATION.md)。

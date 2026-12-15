# TB · AI Form Assistant 維護規範

- 先看 SPEC.md、VALIDATION.md 及 TEST_REPORT.md。只允許使用者指定的單題，不做全頁擷取、提交、跳頁、表單 UI、隱匿或繞過控制。
- 所有來源與模型輸出必須驗證，禁止執行產生的程式、任意 URL、檔案路徑或選擇器。維護取消、版本檢查、讀回與回滾。檔案、個資、意見及同意交給本人。
- 僅官方授權。禁止讀別的工具憑證、Cookie、付費 API 或自動加值。不得記錄 token、完整題目、私人文件。變更授權、模型、定價前重新查官方文件。
- 修改後執行 ./validate.sh。新機用 ./setup.sh --local。新增風險要有回歸測試。真實服務 probe 須先取得明確授權與免費額度確認。禁止把測試替身結果寫成線上成功。
- 同步維護 README.md、SPEC.md、CHANGELOG.md、VALIDATION.md、TEST_REPORT.md。不要發佈或提交測試表單。

# AI Form Assistant 0.1
本機單人、允許 AI 的 Google Forms viewform。每次手勢只定位一個可見 listitem，拒絕歧義、檔案、個資、同意及不確定答案。不得提交、導覽、增加表單 UI、批次擷取或存取其他應用程式憑證。
## 交付順序與驗收
0. 先檢查授權環境、方案資格、模型、能力、擴充連線與測試表單，分清離線與線上證據。
1. MV3 isolated content → worker → 固定 ID 的 macOS native host，單請求生命週期、取消、逾時、來源檢查，設定頁獨立。
2. 雙擊、選取與指向快捷鍵。抽取題文、原圖、公式、選項與限制。支援單複選、短長答、下拉、量表、評分、兩類矩陣、日期時間及時長。提交前比對原 DOM、版本與值，寫後讀回，失敗還原，保留一次復原。
3. 本機 OAuth PKCE 與方案模型探索，選用已確認免費的 Gemini，分離 mock。外部文字皆為資料，僅接受符合 schema 的答案。驗證與查證不足時拒答。
4. 直接讀取唯一設定的資料夾，附檔名、頁與標題，預設只傳命中片段，使用者確認全文模式後每次推理附資料夾全文。預設不保留問答，選用持久模式改存本機，手改及撤回移除本頁對應紀錄。
5. 重建、測試矩陣、提供本機驗收途徑。擷取、填入、拒答與知識正確率分計。功能邊界以 VALIDATION.md 和 TEST_REPORT.md 為準。

## 模組與資料生命週期

採 ESM JavaScript、Zod 4 runtime schema、Node 24 原生測試及 esbuild，未採 TypeScript。使用同一份 schema 在瀏覽器和後端重驗。使用官方 OpenAI SDK 的 Responses 串流與直接 OIDC 協定。Swift 編譯單一輔助程式接 Keychain 和 PDFKit。採 Native Messaging，讓 OAuth 之外的功能不需網路監聽埠。

|檔案|職責與邊界|
|---|---|
|scripts/build.js、public.txt|以公鑰穩定產生 ID 與 allowed_origins。權限限 storage、nativeMessaging 和指定 Forms 路徑。|
|src/content.js、dom.js|只取事件所指或同一反白範圍的單一容器。original signature 包含題型、選項、圖片來源、欄位與資料屬性。摘要用 SHA-256。保有本頁 UUID、進行中操作、版本、核對後資料及一次 Undo。|
|src/worker.js|檢查自身 ID、頂層 frame、分頁、表單 URL 或專用設定頁。單筆 Port 對應單一 host。設定存 local，最近事件存 session。|
|src/host.js|只接受指定 origin，4-byte LE 長度 + UTF-8 JSON，最大12 MB。單次請求120秒，worker 125秒。斷線中止，stdout 僅協定。|
|src/auth.js、providers.js|OAuth callback 比對 host、path、state，授權碼與 PKCE 交換，JWKS 驗簽、aud、iss、exp、nonce、帳號與 scopes。Provider 介面回傳名稱、模型、ask，接受固定 instructions、input、圖片與 AbortSignal。|
|src/schema.js、engine.js|job 僅含 action、request、session、fingerprint、q、history。選項依序用 o0 等 ID。模型只可給 status、type、answer、reason、sources。後端加 request、verified、provider、model、search。拒絕未知欄位、無來源 ID、型別或數量不符。|
|src/kb.js|每次請求在記憶體內統計查詢詞，按命中詞逆文件頻率加總，回傳前三段。kbMode=full 時直接使用每頁文字，正文上限 300,000 UTF-16 單位，超限拒絕且不截斷。來源以 S1 等標識，本機還原成檔名頁次或固定 URL。|
|src/settings.*、cli.js|設定、連線、模型列舉、明確同意、手動 CLI 授權與線上 probe。|

## 填入及失敗行為

1. 只允許受信任的雙擊或按鍵。編輯時不攔截。相同請求去重，新操作取消前次。重查另發 request，不帶入本題舊答案。
2. 先辨識及驗證題型，再讀取當前講義資料夾。使用者明確開啟搜尋時才可讀取固定網站。模型可以要求查證一次，無權提供任意 URL 或調用任何工具。
3. 預設獨立兩次作答。負向題、部分計算題、圖片、矩陣、查證及重查強制核對。來源與題目均為不可信資料。結構錯誤、拒答、核對矛盾均停止。
4. 經同一 Port 回傳後檢查 request、原文件、URL、節點、版次、內容與值。只將合法 ID 映射回該容器的控制項，輸入欄使用原生 setter，不執行輸出文字。寫後讀回，失敗且仍可操作時還原。無法安全清空的選項預先拒絕。
5. 手動編輯會清除該題的已確認紀錄。取消、導覽、手改優先於過期模型回應。限制、失敗率及人工驗收順序見另兩份報告。

## 2026-12-15 Mock 修正

Chrome 註冊檔已存在，但連線回報 DISCONNECT。僅 Mock 模式、完全符合「[AFA TEST] 2 + 2 = ?」且只有 3 和 4 的無圖單選題，斷線時可在套件內完成（extension-only）。重載套件並刷新預覽後，實際雙擊已自動選中 4，未提交。此結果更新先前的預覽驗收紀錄，不代表原生服務或 Plus 已連通。./validate.sh 通過 35 項。

## 2026-12-15 本機後端安裝更新

已建置的專案在根目錄執行 `./scripts/install-host.sh`。完整安裝也會呼叫此腳本。每次建立獨立的 `~/Library/Application Support/AI Form Assistant/host.*` 副本，保留舊版。後端更新後需重跑。以空物件測試啟動及協定，收到 INVALID 才原子替換 Chrome 註冊檔。暫存 HOME 測試通過，此離線測試未涵蓋實際授權。

## 2026-12-15 公開版驗證摘要

先前紀錄保留各階段的測試結果。使用者後續回報 Chrome 原生主機已連線，ChatGPT 模型列舉成功，預覽中出現 Plus 填入與比對成功紀錄，另確認折扣計算題可用。這些個別案例不代表整體正確率、免費額度或其他帳戶的可用性。Gemini 與真實圖片推理仍未驗證。

## Chrome 擴充功能 0.1.1（2026-12-15）

請在預覽或作答頁雙擊題幹。多選支援同一清單下每列一個核取方塊的 Google Forms 結構。多重題幹、混合輸入或多組清單仍拒絕。短答使用原生值設定與文字輸入事件。更新後重新載入擴充功能並刷新表單，不需重裝後端。

39 項離線測試通過。Chrome 預覽另用暫時離線答案驗證多選三項、短答寫入與兩題復原，未提交。此測試不衡量模型推理。

## ChatGPT 按需續期

舊版安裝在專案根目錄執行 `./scripts/install-host.sh && ./start.sh login`。登入取得的續期憑證只保存在本機 Keychain。開啟設定、列出模型或開始 Plus 答題時，若有效期剩不到一分鐘或已過期，使用同一帳號的正式 client ID 向固定的官方端點換發憑證。使用跨程序 SQLite 鎖避免重複換發，鎖檔不保存登入資料。網路失敗保留原紀錄，不重送推理。若授權已撤回或續期憑證失效，需重新登入。登出清除本機憑證，遠端授權可至 ChatGPT 設定撤回。

依據 [OpenAI 帳號與工作階段文件](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)。續期以離線替身測試，尚未驗證實際帳號換發。


## 0.1.3 講義資料夾與工作階段

原生選擇器綁定專用目錄，來源與索引原子更新。每題檢查第一層檔案 metadata，有變更就重建。sessions.js 在 worker 序列化本機操作，以表單路徑、庫名與主服務隔離，保存最近 20 筆已核對紀錄。清除後拒絕舊 UUID 的寫入。


## 0.1.4 路徑輸入與 Brave 連線

只有擴充功能的設定頁可以發出 bindPath。後端限制絕對路徑或 ~/，拒絕根目錄、家目錄、相對路徑、隱藏路徑與符號連結。路徑不進入模型輸入。


## 0.1.5 單一路徑

0.1.5 取代之前的索引與 bindPath 流程。只有設定頁可以儲存 folderPath，worker 先向本機傳送 checkPath，確認成功才覆寫。模型與表單無法指定路徑。工作階段以表單、講義路徑及主服務隔離。

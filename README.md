# AI Form Assistant

此 fork 的全文模式請使用 **Code → Download ZIP** 下載目前分支。儲存庫內的 `AI-Form-Assistant-public.zip` 是舊版。更新時請同時安裝本機後端並重新載入新版擴充功能。

在 Google Forms 雙擊一道題目，讓 Chrome 擴充功能讀取該題、取得建議答案並填入。你可以檢查答案、手動修改，或按 **Option + Z** 復原。程式不會提交或跳頁。僅適用於允許 AI 協助的練習與一般表單。

**macOS Apple Silicon · Chrome Manifest V3 · Node.js 24**

|想做什麼|從哪裡開始|
|---|---|
|不使用雲端額度，先測試雙擊|[安裝](#1-安裝) → [Mock 測試](#2-載入與離線檢查)|
|連接自己的帳號|[ChatGPT](#3-continue-with-chatgpt) 或 [Gemini](#4-gemini-備援選用)|
|使用講義輔助回答|[知識庫與資料傳送](#6-本機知識庫與隱私)|

> 雲端推理會傳送題目並消耗額度。請先確認帳戶資格及用量，勿輸入個資或機密內容。支援的題型與限制見 [測試報告](TEST_REPORT.md)。

## 1 安裝

需 Google Chrome、Node.js 24 含 npm、Xcode Command Line Tools。用 Terminal 檢查 `node -v`、`npm -v`、`xcode-select -p`。缺少開發工具時執行 `xcode-select --install`，Node 可用 [官方安裝程式](https://nodejs.org/)。

從 GitHub 選擇 **Code → Download ZIP**，解壓後在含有 `package.json` 的專案根目錄開啟 Terminal，執行以下指令。

```bash
chmod +x setup.sh start.sh validate.sh scripts/install-host.sh
./setup.sh
```

安裝腳本會用鎖定版本安裝依賴、編譯 Swift、打包、跑測試，最後把後端複製到 Application Support 並將更新路徑的註冊檔寫到 ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/local.ai_form_assistant.json。不要用 sudo。Chrome 按需執行 start.sh，每個請求使用獨立程序，不必保持 Terminal 開啟。搬動資料夾或改 Node 位置後要重跑。只想建置及測試可用 `./setup.sh --local`。

### Brave（macOS）

使用 `AFA_BRAVE=1 ./setup.sh` 建置安裝，從 `brave://extensions` 載入同一次建置的 `dist/extension`。更新及驗證也要設定 `AFA_BRAVE=1`。Brave 使用 Google/Chrome/NativeMessagingHosts 目錄，這個版本會另建 `local.ai_form_assistant_brave.json`，保留 Chrome 原有檔案。同 ID 的 Chrome 擴充功能也能存取此後端。若舊版只顯示 INVALID，請確認擴充功能和本機後端來自同一次建置。

## 2 載入與離線檢查

1. 打開 `chrome://extensions`，開啟開發人員模式，按「載入未封裝項目」，選本專案 **dist/extension**。核對 ID 為 `kmhlbkaceemdhhleeaggdpkcnljcdnlh`。固定到工具列。每次重新載入套件後重新整理表單。
2. 打開工具列圖示，確認「本機已連線」。未登入時顯示 LOGIN_REQUIRED 屬正常。選 Mock 並儲存，其餘授權勾選保持關閉。
3. 自行建立一份未發布的測試表單，新增不必填的選擇題 `[AFA TEST] 2 + 2 = ?`，選項依序為 3、4，在預覽測試。
4. 雙擊題目文字，應只選中 4。按 Option+Z 應回復空白。Mock 只處理這類有指定前綴的測試題，不能拿來解一般題。沒有發布或送出步驟。

## 3 Continue with ChatGPT

節省額度時可選 `medium` 並關閉「獨立重答並比對」。部分計算題、圖片與矩陣題仍會觸發額外核對。下方 probe 為選用測試。

先到 ChatGPT 的設定檢查方案用量和可用額度。若有額外付費、購買點數或自動加值的可能，保持授權勾選關閉，勿執行 probe。程式沒有購買功能，無法從模型清單判定個人剩餘額度。

```bash
./start.sh login
./start.sh models
```

在系統瀏覽器確認登入的是你的帳號，核對 AI Form Assistant、工作區及 ChatGPT 方案使用權限後自行同意。回到 Terminal 看模型表。若 macOS 詢問鑰匙圈權限，先確認是本專案編譯的 mac 輔助程式。不要把回呼網址、Token 或密鑰貼到聊天或設定。使用官方 OAuth、獨立註冊與方案授權，不讀 Codex 或瀏覽器憑證，不使用一般 OpenAI API Key。僅有登入成功尚不足以確認方案推理可用。

確認僅會消耗方案內額度後，可執行下列已知答案測試。會送出兩題算術及一題簡單圖片，圖片題有二次核對。每次執行會消耗額度。失敗即停，未完成項目不得記 PASS。

```bash
./start.sh probe plus --confirmed-free
# 指定實際列出的模型與 effort 時使用下一行，替換 MODEL_SLUG
./start.sh probe plus --confirmed-free MODEL_SLUG high
```

打開設定，選 ChatGPT 方案、模型與推理程度，勾選方案及資料傳送確認後儲存。預設 high，若不支援可改 auto 省略參數。明確選擇的模型不可用時會停止。舊版首次更新請重新登入。若登入顯示 Auto-refresh enabled，後續會按需續期。若顯示 LOGIN_REQUIRED 或 EXPIRED，請執行 `./start.sh login`。執行 `./start.sh logout` 清除本機 Plus 和 Gemini 憑證，保留主機與註冊 ID 以便同帳號重登。另可在 ChatGPT 設定撤回授權。

## 4 Gemini 備援（選用）

1. 先查看[價格](https://ai.google.dev/gemini-api/docs/pricing)和[資料條款](https://ai.google.dev/gemini-api/terms)。只用未綁定帳單、具有免費額度的獨立專案。若無法確認，請保持關閉。本機無法從 API Key 驗證雲端是否已綁帳單。
2. `./start.sh gemini`，確認無帳單與資料條款後鍵入 YES，再於隱藏輸入提示貼入 Key。確認有效 24 小時。變更帳單前先停用並 logout。若要測試可執行 `./start.sh probe gemini --confirmed-free`。
3. 設定中勾選 Gemini 免費資料處理同意，再選 Gemini 為主服務或勾選備援。僅在 Plus 未登入、過期、未授權方案或額度不足時允許備援。免費端 429 停止，不自動重試或換付費模型。固定 gemini-4-hydrogen，沒有連線實測。免費資料可能用於改善產品，勿傳私密資料。

## 5 操作

|觸發|行為|
|---|---|
|雙擊題幹或非控制區|只回答該題，可關閉|
|Option+A|回答反白的單題，無反白時以指標所在題為準|
|Option+S|重新推理並獨立核對|
|Option+Z|撤銷本頁最近一次改變，若使用者已修改則停止|
|Option+X|停止待處理請求，無法收回已送出的資料或額度|

在彈窗修改快捷鍵，格式如 Alt+KeyA、Ctrl+Shift+KeyJ、Meta+KeyB，四組需不同。輸入欄編輯中不攔截。取消或撤銷也可從表單分頁的工具列彈窗操作。完整設定頁適合管理資料庫。操作狀態只在套件內顯示。

## 6 本機知識庫與隱私

在「完整設定頁 → 知識庫」貼上專用資料夾路徑（例如 `~/Documents/計網講義`），按「連結此路徑」，看到檔案數後選載入模式並儲存。庫名可留白以使用資料夾名稱。也可輸入庫名後按「選擇講義資料夾」。路徑只送到本機程式，模型僅取得選定模式的文字及來源資訊。之後只要把講義放進該資料夾。每次提問前會檢查第一層檔案的增刪和修改，變更時重建索引。隱藏檔、符號連結、子資料夾不會加入。請留意新檔也會依模式傳送。資料夾移動或失去權限時請重新綁定，空資料夾會停止答題。移除檔案不會刪除已存的歷史問答。資料夾路徑與檔案資訊只保存在本機索引。

「一次匯入個別檔案」可建立靜態索引。也可由 Terminal 指定資料夾或多檔。重建同名庫會整批取代舊索引，更新時請指定完整來源清單。

```bash
./start.sh index 計組 "$HOME/Documents/計組"
./start.sh list
# 確認不再需要該索引後才執行
./start.sh delete 計組
```

PDFKit 取文字層，PPTX 取投影片文字，TXT/MD 使用 UTF-8。單檔上限 50 MB。跳過符號連結及隱藏目錄。檔名、頁次、推估標題與全文索引以明文保存在 ~/Library/Application Support/AI Form Assistant/index，移除索引不動原檔。

- 開啟雲端解題會送本題文字、欄位限制、選項、可讀圖片、回答偏好。預設「搜尋相關片段」最多附三個命中片段，每段最多800字與檔名、頁次、標題。短文件可能全部命中。
- **全文載入**：開啟「完整設定頁 → 知識庫」，先選庫，再將「載入模式」改成「全文載入」，按「儲存設定」並確認。既有索引可直接使用。每次答題、核對、查證後重答或 Gemini 備援都會傳送整庫可擷取文字、檔名、頁次與標題，不含講義圖片。設定跨表單生效，沒有雲端常駐工作階段。使用完可切回片段並儲存。同名重建會立即改變已選庫的內容。
- 本機按 UTF-16 計算正文，超過 300,000 單位會停止並回報 `KB_TOO_LARGE`。模型仍可能因上下文不足而拒絕，請改用較小的庫或片段模式。
- **保留工作階段直到清除快取**：在「回答與查證」勾選並儲存。重開表單或瀏覽器會沿用同一表單路徑、庫名、主服務的本機工作階段。最近 20 筆已核對問答（題幹前 160 字元、答案、來源、時間及題目指紋）存於瀏覽器本機，後續帶入模型，排除正在作答的題目。停用只暫停使用，按「清除快取並重設工作階段」才會刪除全部表單的本機問答，保留索引、設定和登入。這不會刪除已傳送的資料，亦不保證雲端快取。
- 未開啟保留工作階段時，本頁 Context 預設關閉。啟用後附同一文件最多四筆經核對的題幹、答案及來源。清除暫存會取消請求並移除復原紀錄，不會擦除表單答案、索引、設定或憑證。導覽、重新整理後不保留上下文。
- 查詢預設關閉。開啟後可能讀取固定的 OpenAI、Chrome、Gemini 官方文件，或將題幹前180字傳給中／英文 Wikipedia。沒有啟用付費搜尋工具。需官方規範而無對應文件會拒答。外部資料可能不完整。
- 只使用有權分享的題目、講義和圖片。敏感內容偵測是輔助措施，勿在個資、意見、簽署、同意、機密或禁止 AI 的題目觸發。Google Forms 本身可能自動儲存草稿。

## 7 排錯與移除

- HOST_ERROR、DISCONNECT 或無法連線時重新執行 setup.sh，核對 ID、專案位置、Chrome 設定檔及 macOS 是否允許 Chrome 存取桌面資料夾。必要時將專案移到家目錄下的開發目錄並重跑安裝。
- KEYCHAIN、EPERM 表示本機存取遭拒。請用自己的 Terminal 執行，登入須允許短暫開啟 127.0.0.1 回呼。PLUS_LIMIT、FREE_LIMIT 等待服務恢復，勿改用付費專案。
- NO_CLEAR、STRUCTURE、IMAGE_CORS、SEARCH_REQUIRED、DISAGREE、STALE、WRITE_FAILED 表示無法安全填入或查證。人工檢查原題，尤其網站重繪後。詳細限制見 TEST_REPORT.md。
- 開發後執行 `./validate.sh`，於擴充功能管理頁重新載入並刷新表單。移除時先 logout，在 Chrome 刪除套件，再移除上列專用 host JSON 與不再需要的索引。

## 8 開發與驗證

- 首次開發執行 `./setup.sh --local`，只建置並測試，不修改 Chrome 註冊檔。
- 修改後執行 `./validate.sh`。若後端有異動，執行 `./scripts/install-host.sh` 更新獨立副本。重新載入擴充功能後也要重新整理表單。
- 若紀錄顯示 `mock · extension-only`，代表內建測試題已填入，仍需檢查原生主機連線。
- 參閱 [架構與限制](SPEC.md)、[驗證紀錄](VALIDATION.md) 及 [更新紀錄](CHANGELOG.md)。

本專案為獨立開發的工具，與 Google、OpenAI 無隸屬關係。

## Chrome 擴充功能 0.1.1（2026-12-15）

請在預覽或作答頁雙擊題幹。多選支援同一清單下每列一個核取方塊的 Google Forms 結構。多重題幹、混合輸入或多組清單仍拒絕。短答使用原生值設定與文字輸入事件。更新後重新載入擴充功能並刷新表單，不需重裝後端。

39 項離線測試通過。Chrome 預覽另用暫時離線答案驗證多選三項、短答寫入與兩題復原，未提交。此測試不衡量模型推理。

## ChatGPT 按需續期

舊版安裝在專案根目錄執行 `./scripts/install-host.sh && ./start.sh login`。登入取得的續期憑證只保存在本機 Keychain。開啟設定、列出模型或開始 Plus 答題時，若有效期剩不到一分鐘或已過期，使用同一帳號的正式 client ID 向固定的官方端點換發憑證。使用跨程序 SQLite 鎖避免重複換發，鎖檔不保存登入資料。網路失敗保留原紀錄，不重送推理。若授權已撤回或續期憑證失效，需重新登入。登出清除本機憑證，遠端授權可至 ChatGPT 設定撤回。

依據 [OpenAI 帳號與工作階段文件](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)。續期以離線替身測試，尚未驗證實際帳號換發。

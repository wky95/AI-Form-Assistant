# Phase 0 驗證紀錄

2026-12-14 開始，跨午夜完成離線重測。Darwin arm64、Node 24.5.0、npm 11.5.1、Chrome 158.0.8127.108。官方文件由可連網的閱讀環境查閱。終端執行環境和已登入的 Chrome 具有不同權限。

|項目|狀態|實測與後續判準|
|---|---|---|
|1 官方 ChatGPT OAuth|BLOCKED|./start.sh login 得 KEYCHAIN。獨立測試回呼 listen 127.0.0.1 得 EPERM，curl auth.openai.com 無 DNS。未開啟或完成登入。需本人在 Terminal 執行 README 第3節。|
|2 個人 Plus 額度|BLOCKED|官方 cookbook 列出本機個人專案。仍需實際授權、方案用量檢查及 completed 回應。|
|3 官方 SDK 及授權函式庫本機功能|PASS|openai 6.26.0 成功解析模擬 HTTP/SSE，jose 6.2.17 驗證本地簽署的 JWT，拒絕錯誤 audience、nonce 與 subject。未測真實服務。|
|4 帳戶模型|BLOCKED|尚無授權，需 /v1/models 回傳可見清單。|
|5 文字推理|BLOCKED|無方案 token。probe 已建立，未向雲端送題。|
|6 Reasoning effort|BLOCKED|auto 省略參數，其餘需以帳戶實際模型逐項 probe。無已確認支援清單。|
|7 真實模型 JSON|BLOCKED|離線 schema 與拒絕測試通過，不能證實模型輸出品質。|
|8 圖片推理|BLOCKED|已離線測原圖和選項關聯。未完成真實視覺推理。|
|9 託管 Web Search 與額外費用|BLOCKED|未確認方案零額外費用，未啟用。獨立公開網站搜尋線上 NOT TESTED。|
|10 Chrome → Native Host|BLOCKED|./setup.sh 建置和測試通過，install 至 Chrome NativeMessagingHosts 時 Operation not permitted。Chrome headless 啟動退出134。模擬 Chrome 接真 host 成功，仍需安裝後以彈窗驗收。|
|11 真表單擴充功能填答|BLOCKED|已在已登入的 Chrome 建立未發布測試表單，手動讀取選項、選4、清除，確認未送出。待第10項後用 Mock 雙擊與 Undo。|
|12 Gemini Free|BLOCKED|沒有使用者提供且確認未綁帳單的 key，也未取得免費資料處理同意。未發出請求。|

## 分項實驗

- PASS。已建立並儲存 本機測試表單。人工預覽見 listitem、heading、radiogroup、aria-checked 與「清除選取的項目」。未發布。fixtures/smoke.html 是據此簡化的重建。
- PASS。npm registry DNS 失敗後，從本機有完整性雜湊的快取建立鎖檔，npm ci --offline --ignore-scripts --no-audit 安裝34個套件。Swift、esbuild 和 node --test 可重跑。
- PASS。打包的 MV3 content 和 worker 在 VM 中使用模擬 Chrome API 接上 start.sh 及原生長度前綴協定，詳見 TEST_REPORT.md。
- FAIL。受限終端不能直接寫 Chrome 註冊目錄。用自己的 Terminal 執行 ./setup.sh 後才可將第10、11項重測。

## 開發前查閱的官方文件

1. [Sign in with ChatGPT](https://developers.openai.com/siwc) 和 [Quickstart](https://developers.openai.com/siwc/quickstart) 區分身分登入與方案 scope。
2. [Cookbook](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt)、[註冊流程](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) 與 [模型探索](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)。採公開協定自行實作 PKCE 加 jose，不依賴無法離線取得的 DevKit。OAuth access token 只用於官方方案路徑。
3. [Preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)。使用 instructions、input 陣列、stream true、store false，不開託管檔案搜尋、程式執行或其他工具。
4. [Gemini API](https://ai.google.dev/gemini-api/docs)、[定價](https://ai.google.dev/gemini-api/docs/pricing)。採 Interactions API 標準文字及圖片輸入。開發時 Hydrogen 標準免費欄列免費輸入與輸出，付費專案可產生費用。此資訊不代表任何個別帳戶資格。
5. [Chrome Extensions](https://developer.chrome.com/docs/extensions/)。採 MV3、隔離腳本、Native Messaging。

## 2026-12-15 Mock 修正

Chrome 註冊檔已存在，但連線回報 DISCONNECT。僅 Mock 模式、完全符合「[AFA TEST] 2 + 2 = ?」且只有 3 和 4 的無圖單選題，斷線時可在套件內完成（extension-only）。重載套件並刷新預覽後，實際雙擊已自動選中 4，未提交。此結果更新先前的預覽驗收紀錄，不代表原生服務或 Plus 已連通。./validate.sh 通過 35 項。

## 2026-12-15 本機後端安裝更新

已建置的專案在根目錄執行 `./scripts/install-host.sh`。完整安裝也會呼叫此腳本。每次建立獨立的 `~/Library/Application Support/AI Form Assistant/host.*` 副本，保留舊版。後端更新後需重跑。以空物件測試啟動及協定，收到 INVALID 才原子替換 Chrome 註冊檔。暫存 HOME 測試通過，此離線測試未涵蓋實際授權。

## 2026-12-15 公開版驗證摘要

先前紀錄保留各階段的測試結果。使用者後續回報 Chrome 原生主機已連線，ChatGPT 模型列舉成功，預覽中出現 Plus 填入與比對成功紀錄，另確認折扣計算題可用。這些個別案例不代表整體正確率、免費額度或其他帳戶的可用性。Gemini 與真實圖片推理仍未驗證。

## Chrome 擴充功能 0.1.1（2026-12-15）

請在預覽或作答頁雙擊題幹。多選支援同一清單下每列一個核取方塊的 Google Forms 結構。多重題幹、混合輸入或多組清單仍拒絕。短答使用原生值設定與文字輸入事件。更新後重新載入擴充功能並刷新表單，不需重裝後端。

39 項離線測試通過。Chrome 預覽另用暫時離線答案驗證多選三項、短答寫入與兩題復原，未提交。此測試不衡量模型推理。

正式版 0.1.1 在 Chrome 表單預覽以已授權的 Plus medium 各觸發一次短答與多選，兩次均回報 FILLED 且已比對。讀回短答正確、多選三項正確，前題內容保留。未提交。僅代表本次兩個案例，無法由此推算整體正確率或實際額度消耗。

## ChatGPT 按需續期

舊版安裝在專案根目錄執行 `./scripts/install-host.sh && ./start.sh login`。登入取得的續期憑證只保存在本機 Keychain。開啟設定、列出模型或開始 Plus 答題時，若有效期剩不到一分鐘或已過期，使用同一帳號的正式 client ID 向固定的官方端點換發憑證。使用跨程序 SQLite 鎖避免重複換發，鎖檔不保存登入資料。網路失敗保留原紀錄，不重送推理。若授權已撤回或續期憑證失效，需重新登入。登出清除本機憑證，遠端授權可至 ChatGPT 設定撤回。

依據 [OpenAI 帳號與工作階段文件](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)。續期以離線替身測試，尚未驗證實際帳號換發。


## 0.1.2 全文載入

以 Node 24 執行 ./validate.sh。手動驗收可先建兩個測試庫，切換至全文後取消確認並重開設定，確認未儲存。再次選擇全文並確認，重開後應保留。切換庫後應回到片段模式。


## 0.1.3 講義資料夾與工作階段

選一個專用講義目錄，確認新增、修改、移除後下次提問才刷新。重開相同表單應復用 UUID，清除快取後首次作答應換 UUID，知識庫仍在。雲端推理另行授權。


## 0.1.4 路徑輸入與 Brave 連線

在 Brave 貼上測試資料夾路徑，確認已連結檔案數。用未發布表單預覽查詢隨機字串，改動檔案後再查下一題，逐字比對。


## 0.1.5 單一路徑

儲存一個資料夾，確認檔案數。測試無效路徑不覆寫，再切換不同目錄並確認無舊內容，最後清空路徑停用。

# 0.1.0 · 本機驗收版

- 建立 MV3、單題 DOM 操作、可改快捷鍵、設定頁、Native Messaging、macOS Keychain 和本機知識庫。
- 實作 ChatGPT 方案 OAuth、Gemini 明示授權備援、Mock、結構驗證、獨立核對、限定搜尋與暫時上下文。
- 依實際預覽增加 preview 路由、繁中清除按鈕、無法撤銷時拒答。修正長答換行與手改中斷後的忙碌狀態。
- 仍待本人完成安裝、OAuth、雲端與 Chrome 真機驗收。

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

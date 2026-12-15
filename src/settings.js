const $ = (id) => document.getElementById(id),
  send = (action) =>
    chrome.runtime.sendMessage(
      typeof action === "string" ? { action } : action,
    );
const show = (t) => ($("notice").textContent = t);
function recent(x) {
  $("recent").textContent = x
    ? [x.at, x.code, x.provider, x.model, x.search, x.verified ? "已比對" : ""]
        .filter(Boolean)
        .join(" · ")
    : "尚無紀錄";
}
chrome.storage.onChanged.addListener((c, a) => {
  if (a === "session" && c.recent) recent(c.recent.newValue);
});
function add(k, v, t = v) {
  if (v && !Array.from($(k).options).some((o) => o.value === v))
    $(k).add(new Option(t, v));
}
async function init() {
  const r = await send("get"),
    s = r.settings;
  recent(r.recent);
  add("model", s.model);
  for (const [k, v] of Object.entries(s)) {
    if (k === "keys") v.forEach((key, i) => ($("k" + i).value = key));
    else $(k)[typeof v === "boolean" ? "checked" : "value"] = v;
  }
  $("open").onclick = () => chrome.runtime.openOptionsPage();
  for (const action of ["clear", "undo", "cancel"])
    $(action).onclick = async () => {
      const x = await send(action);
      show(
        x.ok
          ? action === "clear"
            ? "已清除快取，下一題將建立新工作階段"
            : "操作已送出"
          : x.error || "請在表單頁開啟",
      );
    };
  $("save").onclick = async () => {
    const settings = Object.fromEntries(
      Object.entries(s).map(([k, v]) => [
        k,
        k === "keys"
          ? v.map((_, i) => $("k" + i).value)
          : $(k)[typeof v === "boolean" ? "checked" : "value"],
      ]),
    );
    settings.folderPath = settings.folderPath.trim();
    if (!settings.folderPath) settings.kbMode = "search";
    if (settings.kbMode === "full") {
      const targets =
        settings.provider === "mock"
          ? "Mock 離線"
          : settings.provider === "gemini"
            ? "Gemini"
            : settings.fallback
              ? "ChatGPT 或 Gemini 備援"
              : "ChatGPT";
      if (
        !confirm(
          `確定啟用「${settings.folderPath}」全文載入？目前服務為 ${targets}。每次雲端答題與核對都會傳送整個資料夾的文字、檔名及頁碼，並消耗額度。`,
        )
      )
        return;
    }
    $("save").disabled = true;
    show(settings.folderPath ? "正在檢查資料夾…" : "正在儲存…");
    const x = await send({ action: "save", settings }).catch(() => ({
      ok: false,
      error: "連線中斷，請重新開啟設定頁",
    }));
    $("save").disabled = false;
    const errors = {
      FOLDER_PATH: "請使用 / 或 ~/ 開頭的專用資料夾，避免隱藏與上層路徑",
      FOLDER_UNAVAILABLE: "無法開啟資料夾，請檢查路徑、權限與符號連結",
      FOLDER_EMPTY: "資料夾第一層沒有可讀的講義",
      FILE_SIZE: "資料夾中有檔案超過 50 MB",
      INVALID: "請確認本機後端與擴充功能都已更新",
    };
    if (!x.ok)
      return show(
        (Object.hasOwn(errors, x.error)
          ? errors[x.error]
          : x.error || "無法儲存") + "。原設定未變更",
      );
    $("kbMode").value = settings.kbMode;
    show(x.count ? `已儲存，找到 ${x.count} 份講義` : "已儲存，未使用講義");
  };
  const x = await send("status");
  $("link").textContent = x.ok
    ? "本機已連線 · ChatGPT " +
      x.state +
      " · Gemini " +
      (x.free ? "已設" : "未設")
    : "本機未連線 · " + x.error + " · Mock 測試題可離線操作";
  if (x.ok) {
    x.catalog.forEach((m) => add("model", m.slug, m.name));
  }
}
init().catch(() => show("請重新載入擴充功能"));

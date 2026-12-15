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
  add("kb", s.kb);
  for (const [k, v] of Object.entries(s)) {
    if (k === "keys") v.forEach((key, i) => ($("k" + i).value = key));
    else $(k)[typeof v === "boolean" ? "checked" : "value"] = v;
  }
  function labelLibrary(name, info) {
    add("kb", name);
    const item = Array.from($("kb").options).find((o) => o.value === name);
    item.textContent = info?.folder
      ? name + " · 資料夾 " + info.folder + "（" + info.count + " 份）"
      : name;
  }
  const resetMode = () => {
    $("kbMode").value = "search";
  };
  $("kb").onchange = resetMode;
  $("open").onclick = () => chrome.runtime.openOptionsPage();
  for (const action of [
    "save",
    "clear",
    "undo",
    "cancel",
    "bindPath",
    "folder",
    "index",
    "delete",
  ])
    $(action).onclick = async () => {
      const path = $("folderPath").value.trim();
      const importing = ["bindPath", "folder", "index"].includes(action);
      let name = $(action === "delete" ? "kb" : "name").value.trim();
      if (action === "bindPath") {
        if (!path) return show("請貼上講義資料夾的完整路徑");
        if (!name) name = path.split("/").filter(Boolean).at(-1) || "";
      }
      if (importing && name && !/^[\p{L}\d_-]{1,40}$/u.test(name))
        return show("請填寫 1 至 40 字的庫名，限中英文、數字、底線或連字號");
      if (importing && !name) return show("請先輸入知識庫名稱");
      if (action === "delete" && (!name || !confirm("刪除索引 " + name + "？")))
        return;
      if (
        importing &&
        (!name ||
          (Array.from($("kb").options).some((o) => o.value === name) &&
            !confirm(
              "重建 " +
                name +
                "？若這是正在使用的全文庫，新內容將立即套用到後續請求。",
            )))
      )
        return;
      const settings = Object.fromEntries(
        Object.entries(s).map(([k, v]) => [
          k,
          k === "keys"
            ? v.map((_, i) => $("k" + i).value)
            : $(k)[typeof v === "boolean" ? "checked" : "value"],
        ]),
      );
      if (action === "save" && settings.kbMode === "full") {
        if (!settings.kb) return show("請先選擇知識庫");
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
            `確定啟用「${settings.kb}」全文載入？目前服務為 ${targets}。每次雲端答題與核對都會傳送整庫文字、檔名及頁碼，並消耗額度。`,
          )
        )
          return;
      }
      if (importing) {
        show("正在連結講義，請稍候…");
        $(action).disabled = true;
      }
      const x = await send({
        action,
        name,
        settings,
        ...(action === "bindPath" ? { path } : {}),
      }).catch(() => ({ ok: false, error: "連線中斷，請重新開啟設定頁" }));
      if (importing) $(action).disabled = false;
      const errors = {
        FOLDER_PATH: "請使用 / 或 ~/ 開頭的專用資料夾，避免隱藏與上層路徑",
        FOLDER_UNAVAILABLE: "無法開啟資料夾，請檢查路徑、權限與符號連結",
        FOLDER_EMPTY: "資料夾第一層沒有可讀的講義",
        FOLDER_CANCELLED: "已取消選擇，可直接貼上資料夾路徑",
        INVALID: "請確認本機後端與擴充功能都已更新",
      };
      if (!x.ok && importing && Object.hasOwn(errors, x.error))
        return show(errors[x.error]);
      show(
        x.ok
          ? action === "save"
            ? "已儲存"
            : action === "clear"
              ? "已清除快取，下一題將建立新工作階段"
              : "操作已送出"
          : x.error || "請在表單頁開啟",
      );
      if (x.ok && importing) {
        resetMode();
        labelLibrary(name, x);
        $("folderPath").value = "";
        $("name").value = "";
        $("kb").value = name;
        show(
          x.folder
            ? `已連結 ${x.folder}（${x.count} 份），請儲存設定`
            : "已建立 " + x.chunks + " 個片段，請儲存設定",
        );
      }
      if (x.ok && action === "delete") {
        resetMode();
        $("kb").selectedOptions[0].remove();
        $("kb").value = "";
        $("save").click();
      }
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
    x.libraries.forEach((n) => labelLibrary(n, x.folders?.[n]));
  }
}
init().catch(() => show("請重新載入擴充功能"));

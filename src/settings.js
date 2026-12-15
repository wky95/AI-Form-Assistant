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
  const resetMode = () => {
    $("kbMode").value = "search";
  };
  $("kb").onchange = resetMode;
  $("open").onclick = () => chrome.runtime.openOptionsPage();
  for (const action of ["save", "clear", "undo", "cancel", "index", "delete"])
    $(action).onclick = async () => {
      const name = $(action === "delete" ? "kb" : "name").value.trim();
      if (action === "delete" && (!name || !confirm("刪除索引 " + name + "？")))
        return;
      if (
        action === "index" &&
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
      const x = await send({ action, name, settings });
      show(
        x.ok
          ? action === "save"
            ? "已儲存"
            : "操作已送出"
          : x.error || "請在表單頁開啟",
      );
      if (x.ok && action === "index") {
        resetMode();
        add("kb", name);
        $("kb").value = name;
        show("已建立 " + x.chunks + " 個片段，請儲存設定");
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
    x.libraries.forEach((n) => add("kb", n));
  }
}
init().catch(() => show("請重新載入擴充功能"));

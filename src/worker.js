import {
  allowed,
  config,
  storedConfig,
  job,
  result,
  ensure,
} from "./schema.js";
import { sessions } from "./sessions.js";
const updateSession = sessions(chrome.storage.local);
const host = __AFA_HOST__;
const settings = async () =>
  storedConfig((await chrome.storage.local.get("settings")).settings || {});
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const report = async (code, meta = {}) =>
  chrome.storage.session.set({
    recent: { code, at: new Date().toLocaleTimeString(), ...meta },
  });
const safe = (e) =>
  /^[A-Z_0-9]{1,40}$/.test(e?.message) ? e.message : "HOST_ERROR";
chrome.runtime.onConnect.addListener((p) => {
  if (!allowed(p.sender, chrome.runtime.id) || p.name !== "one")
    return p.disconnect();
  let n,
    done = false,
    started = false,
    timer;
  function finish(m) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    n?.disconnect();
    if (m) {
      p.postMessage(m);
      if (!m.ok) report(m.error);
    }
  }
  p.onDisconnect.addListener(() => finish());
  p.onMessage.addListener(async (msg) => {
    try {
      ensure(!started, "DUPLICATE");
      started = true;
      const j = job.parse(msg),
        cfg = await settings();
      if (cfg.persistent) {
        const saved = await updateSession(p.sender.url, cfg, {
          action: "resume",
        });
        ensure(saved.session === j.session, "SESSION_STALE");
        j.history = saved.history.filter(
          (h) => h.fingerprint !== j.fingerprint,
        );
      } else j.history = [];
      if (done) return;
      report("RUNNING");
      n = chrome.runtime.connectNative(host);
      timer = setTimeout(() => finish({ ok: false, error: "TIMEOUT" }), 125000);
      n.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (done) return;
        const q = j.q;
        if (
          cfg.provider === "mock" &&
          q.title === "[AFA TEST] 2 + 2 = ?" &&
          q.type === "radio" &&
          q.options
            .map((o) => o.label)
            .sort()
            .join(",") === "3,4" &&
          !q.images.length
        ) {
          const a = result.parse({
            request: j.request,
            type: q.type,
            status: "ok",
            answer: [q.options.find((o) => o.label === "4").id],
            sources: [],
            reason: "Offline fixture",
            verified: false,
            provider: "mock",
            model: "extension-only",
            search: "none",
          });
          report("RECEIVED", { provider: a.provider, model: a.model });
          return finish({ ok: true, result: a });
        }
        finish({ ok: false, error: "DISCONNECT" });
      });
      n.onMessage.addListener((r) => {
        try {
          ensure(r.ok, r.error);
          const a = result.parse(r.result);
          ensure(a.request === j.request, "REQUEST");
          report("RECEIVED", {
            provider: a.provider,
            model: a.model,
            search: a.search,
            verified: a.verified,
          });
          finish({ ok: true, result: a });
        } catch (e) {
          finish({ ok: false, error: safe(e) });
        }
      });
      n.postMessage({
        ...j,
        config: cfg,
      });
    } catch (e) {
      finish({ ok: false, error: safe(e) });
    }
  });
});
async function route(m, s) {
  if (allowed(s, chrome.runtime.id)) {
    if (m.action === "config") {
      const { keys, double, persistent } = await settings();
      return { keys, double, persistent };
    }
    if (["resume", "remember", "drop"].includes(m.action)) {
      const out = await updateSession(s.url, await settings(), m);
      return { ok: true, session: out.session };
    }
    if (m.action === "report" && /^[A-Z_0-9]{1,40}$/.test(m.code)) {
      const prev = (await chrome.storage.session.get("recent")).recent;
      return report(
        m.code,
        m.code === "FILLED" && prev
          ? {
              provider: prev.provider,
              model: prev.model,
              verified: prev.verified,
              search: prev.search,
            }
          : {},
      );
    }
  }
  ensure(
    s.id === chrome.runtime.id &&
      s.url === chrome.runtime.getURL("settings.html"),
    "DENIED",
  );
  if (m.action === "get")
    return {
      settings: await settings(),
      ...(await chrome.storage.session.get("recent")),
    };
  if (m.action === "status")
    return chrome.runtime
      .sendNativeMessage(host, { action: "status" })
      .catch((e) => ({ ok: false, error: e.message }));
  ensure(["undo", "cancel", "clear", "save"].includes(m.action), "INVALID");
  let count = 0;
  if (m.action === "save") {
    const parsed = config.safeParse(m.settings);
    ensure(parsed.success, "INVALID_SETTINGS");
    const { folderPath } = parsed.data;
    if (folderPath) {
      const checked = await chrome.runtime.sendNativeMessage(host, {
        action: "checkPath",
        path: folderPath,
      });
      ensure(checked.ok, checked.error);
      count = checked.count;
    } else parsed.data.kbMode = "search";
    await chrome.storage.local.set({ settings: parsed.data });
  }
  if (m.action === "clear") {
    await updateSession(null, null, m);
    await chrome.storage.session.clear();
  }
  const all = ["clear", "save"].includes(m.action);
  const tabs = await chrome.tabs.query(
    all ? {} : { active: true, currentWindow: true },
  );
  const ok = await Promise.all(
    tabs.map((t) =>
      chrome.tabs
        .sendMessage(t.id, {
          action: m.action === "save" ? "refresh" : m.action,
        })
        .catch(() => false),
    ),
  );
  return { ok: all || ok.some(Boolean), count };
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  route(m, s)
    .then(reply)
    .catch((e) => reply({ ok: false, error: safe(e) }));
  return true;
});

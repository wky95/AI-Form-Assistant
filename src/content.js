import { config, result, ensure, prior } from "./schema.js";
import {
  questionRoot,
  locate,
  read,
  snapshot,
  images,
  apply,
  unchanged,
} from "./dom.js";
let settings = config.parse({}),
  hover,
  current,
  last,
  busy = false;
let session = crypto.randomUUID();
const history = new Map(),
  versions = new WeakMap();
const status = (code) =>
  chrome.runtime.sendMessage({ action: "report", code }).catch(() => {});
const version = (r) => versions.get(r) || 0;
const key = (e) =>
  [
    e.altKey ? "Alt" : "",
    e.ctrlKey ? "Ctrl" : "",
    e.metaKey ? "Meta" : "",
    e.shiftKey ? "Shift" : "",
    e.code,
  ]
    .filter(Boolean)
    .join("+");
function drop(r) {
  const h = history.get(r);
  history.delete(r);
  if (settings.persistent && h) {
    const { session, fingerprint } = h.record;
    chrome.runtime
      .sendMessage({ action: "drop", session, fingerprint })
      .catch(() => {});
  }
}
function invalidate(r) {
  versions.set(r, version(r) + 1);
  drop(r);
  if (last?.d.root === r) last = null;
  if (current?.root === r) cancel();
}
function cancel() {
  if (current) {
    current.port?.disconnect();
    current.aborter.abort();
    current = null;
    status("CANCELLED");
  }
}
function forget() {
  cancel();
  last = null;
  history.clear();
}
addEventListener("pagehide", forget);
for (const name of ["click", "input", "change", "keydown", "pointerdown"])
  document.addEventListener(
    name,
    (e) => {
      if (
        !e.isTrusted ||
        (name === "keydown" && (e.altKey || e.metaKey || e.ctrlKey))
      )
        return;
      const r = questionRoot(e.target);
      if (
        r &&
        (name === "input" ||
          name === "change" ||
          e.target.closest(
            "input,textarea,select,label,[role=button],[role=option],[role=checkbox],[role=radio],button",
          ))
      )
        invalidate(r);
    },
    true,
  );
function context() {
  const out = [];
  for (const [r, h] of history)
    try {
      if (!unchanged(h.d, h.after)) {
        drop(r);
        continue;
      }
      if (settings.context && h.record.verified) out.push(h.record);
    } catch {
      drop(r);
    }
  return out.slice(-4);
}
async function run(action, root) {
  if (busy) return;
  if (action === "cancel") return cancel();
  if (action === "undo") {
    cancel();
    if (!last) return status("NO_UNDO");
    const old = last;
    busy = true;
    try {
      await old.undo(() => last === old);
      drop(old.d.root);
      last = null;
      status("UNDONE");
    } catch {
      status("UNDO_FAILED");
    } finally {
      busy = false;
    }
    return;
  }
  if (!root) return status("AMBIGUOUS");
  if (current?.root === root && current.action === action) return;
  cancel();
  const op = (current = { root, action, aborter: new AbortController() }),
    v = version(root),
    url = location.href;
  const guard = () =>
    current === op &&
    url === location.href &&
    v === version(root) &&
    root.isConnected &&
    root.getClientRects().length > 0;
  try {
    ensure(guard(), "STALE");
    const d = read(root),
      before = snapshot(d),
      request = crypto.randomUUID();
    if (
      action === "answer" &&
      last?.d.root === root &&
      unchanged(last.d, last.after)
    )
      return status("ALREADY_FILLED");
    const fingerprint = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(d.signature),
        ),
      ),
    ).join("-");
    const q = await images(d);
    ensure(guard() && unchanged(d, before), "STALE");
    drop(root);
    let records = context();
    if (settings.persistent) {
      const saved = await chrome.runtime.sendMessage({ action: "resume" });
      ensure(saved.ok, saved.error || "SESSION_ERROR");
      ensure(guard() && unchanged(d, before), "STALE");
      session = saved.session;
      records = [];
    }
    const port = (op.port = chrome.runtime.connect({ name: "one" }));
    const reply = await new Promise((resolve, reject) => {
      port.onMessage.addListener(resolve);
      port.onDisconnect.addListener(() => reject(Error("DISCONNECT")));
      op.aborter.signal.onabort = () => reject(Error("CANCELLED"));
      port.postMessage({
        action,
        request,
        session,
        fingerprint,
        q,
        history: records,
      });
    });
    ensure(reply.ok, reply.error || "BACKEND");
    const a = result.parse(reply.result);
    ensure(a.request === request && guard(), "STALE");
    busy = true;
    op.applying = true;
    const tx = await apply(d, before, a, guard);
    if (JSON.stringify(before) !== JSON.stringify(tx.after))
      last = { ...tx, d };
    const record = prior.safeParse({
      session,
      fingerprint,
      title: q.title,
      answer: q.options.length
        ? q.options
            .filter((o) => a.answer.includes(o.id))
            .map((o) => o.row + " " + o.label)
        : a.answer,
      sources: a.sources,
      time: Date.now(),
      verified: a.verified,
    });
    if (
      (settings.context || settings.persistent) &&
      record.success &&
      guard()
    ) {
      history.set(root, { d, after: tx.after, record: record.data });
      if (settings.persistent) {
        const saved = await chrome.runtime.sendMessage({
          action: "remember",
          session,
          fingerprint,
          record: record.data,
        });
        if (!saved.ok) return status("SESSION_SAVE_FAILED");
      }
    }
    status("FILLED");
  } catch (e) {
    if (current === op)
      status(/^[A-Z_0-9]{1,40}$/.test(e.message) ? e.message : "CHECK_FAILED");
  } finally {
    op.port?.disconnect();
    if (current === op) current = null;
    if (op.applying) busy = false;
  }
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (
    s.id !== chrome.runtime.id ||
    s.tab ||
    !["undo", "cancel", "clear", "refresh"].includes(m.action)
  )
    return;
  if (m.action === "clear") {
    forget();
    session = crypto.randomUUID();
  } else if (m.action === "refresh") {
    cancel();
    history.clear();
    load();
  } else run(m.action);
  reply(true);
});
async function load() {
  settings = config.parse(
    await chrome.runtime.sendMessage({ action: "config" }),
  );
  if (!settings.context && !settings.persistent) history.clear();
}
load()
  .then(() => {
    document.addEventListener("pointerover", (e) => (hover = e.target), true);
    document.addEventListener("pointermove", (e) => (hover = e.target), true);
    document.addEventListener(
      "pointerout",
      (e) => {
        if (!e.relatedTarget) hover = null;
      },
      true,
    );
    document.addEventListener(
      "dblclick",
      (e) => {
        if (e.isTrusted && e.button === 0 && settings.double)
          run("answer", locate(document, null, e));
      },
      true,
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (
          !e.isTrusted ||
          e.repeat ||
          e.isComposing ||
          e.target.closest(
            "input,textarea,select,[contenteditable=true],[role=textbox]",
          )
        )
          return;
        const i = settings.keys.indexOf(key(e));
        if (i < 0) return;
        const r = i < 2 ? locate(document, hover) : null;
        if (i < 2 && !r) return;
        e.preventDefault();
        run(["answer", "recheck", "undo", "cancel"][i], r);
      },
      true,
    );
  })
  .catch(() => {});

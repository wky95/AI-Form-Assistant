import vm from "node:vm";
import { parseHTML } from "linkedom";
import fs from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { spawn } from "node:child_process";
const hook = () => {
  const set = [];
  return {
    addListener: (f) => set.push(f),
    fire: (...args) => set.forEach((f) => f(...args)),
  };
};
function pair() {
  const a = { onMessage: hook(), onDisconnect: hook() },
    b = { onMessage: hook(), onDisconnect: hook() };
  let closed = false;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ]) {
    x.postMessage = (m) => {
      if (!closed) y.onMessage.fire(JSON.parse(JSON.stringify(m)));
    };
    x.disconnect = () => {
      if (!closed) {
        closed = true;
        y.onDisconnect.fire();
      }
    };
  }
  return [a, b];
}
function run(file, globals) {
  vm.runInNewContext(
    fs.readFileSync("dist/extension/" + file + ".js", "utf8"),
    {
      ...globals,
      URL,
      AbortController,
      AbortSignal,
      TextEncoder,
      crypto,
      console,
      setTimeout,
      clearTimeout,
      structuredClone,
    },
  );
}
function setup(disconnected = false, persistent = false) {
  const origin = JSON.parse(fs.readFileSync("dist/host.json"))
      .allowed_origins[0],
    id = origin.split("/")[2],
    stats = { calls: 0 };
  const wr = {
    id,
    onMessage: hook(),
    onConnect: hook(),
    getURL: (s) => origin + s,
    connectNative() {
      stats.calls++;
      const [client, server] = pair();
      if (disconnected) {
        setTimeout(() => server.disconnect(), 5);
        return client;
      }
      const p = spawn("./start.sh", [origin]),
        chunks = [];
      p.stdin.on("error", () => {});
      p.stdout.on("data", (b) => chunks.push(b));
      p.on("close", () => {
        if (chunks.length)
          server.postMessage(JSON.parse(Buffer.concat(chunks).subarray(4)));
        server.disconnect();
      });
      server.onDisconnect.addListener(() => p.stdin.end());
      server.onMessage.addListener((m) => {
        const body = Buffer.from(JSON.stringify(m)),
          h = Buffer.alloc(4);
        h.writeUInt32LE(body.length);
        p.stdin.write(Buffer.concat([h, body]));
      });
      return client;
    },
  };
  const session = {},
    local = { settings: { provider: "mock", persistent } };
  run("worker", {
    chrome: {
      runtime: wr,
      storage: {
        local: {
          setAccessLevel() {},
          get: async () => structuredClone(local),
          set: async (x) => Object.assign(local, structuredClone(x)),
          remove: async (k) => delete local[k],
        },
        session: {
          get: async () => session,
          set: async (v) => Object.assign(session, v),
        },
      },
    },
  });
  function tab(tabId) {
    const { document, Event } = parseHTML(
      "<html><body>" +
        fs.readFileSync("fixtures/smoke.html", "utf8") +
        "</body></html>",
    );
    const location = { href: "https://docs.google.com/forms/d/demo/preview" };
    const sender = { id, url: location.href, tab: { id: tabId }, frameId: 0 };
    const cr = {
      id,
      onMessage: hook(),
      sendMessage: (m) =>
        new Promise((resolve) => wr.onMessage.fire(m, sender, resolve)),
      connect: ({ name }) => {
        const [c, w] = pair();
        wr.onConnect.fire(Object.assign(w, { name, sender }));
        return c;
      },
    };
    const root = document.querySelector("[role=listitem]"),
      heading = root.querySelector("[role=heading]"),
      nodes = Array.from(root.querySelectorAll("[role=radio]"));
    root.getClientRects = () => [{}];
    for (const n of nodes)
      n.onclick = () =>
        nodes.forEach((x) => x.setAttribute("aria-checked", String(x === n)));
    root.querySelector("[role=button]").onclick = () =>
      nodes.forEach((x) => x.setAttribute("aria-checked", "false"));
    const handlers = {};
    document.addEventListener = (name, f) => (handlers[name] ??= []).push(f);
    document.getSelection = () => null;
    run("content", {
      document,
      location,
      Event,
      chrome: { runtime: cr },
      addEventListener() {},
    });
    function fire(name, fields = {}) {
      handlers[name].forEach((f) =>
        f({
          isTrusted: true,
          target: heading,
          button: 0,
          preventDefault() {},
          ...fields,
        }),
      );
    }
    return {
      fire,
      root,
      location,
      nodes,
      key: (code) => fire("keydown", { code: "Key" + code, altKey: true }),
      value: () => nodes.map((n) => n.getAttribute("aria-checked")).join(","),
    };
  }
  return { tab, stats, session, local };
}
test("bundled content → worker → native mock, two tabs, duplicate, undo, recheck", async () => {
  const { tab, stats, session } = setup(),
    a = tab(1),
    b = tab(2);
  await wait(20);
  a.fire("dblclick");
  a.fire("dblclick");
  b.fire("pointermove");
  b.key("A");
  for (
    let i = 0;
    i < 80 && (a.value() !== "false,true" || b.value() !== "false,true");
    i++
  )
    await wait(50);
  assert.equal(stats.calls, 2, JSON.stringify(session));
  assert.equal(a.value(), "false,true");
  assert.equal(b.value(), "false,true");
  await wait(100);
  a.key("Z");
  await wait(120);
  assert.equal(a.value(), "false,false");
  assert.equal(b.value(), "false,true");
  b.key("S");
  await wait(100);
  assert.equal(stats.calls, 3);
  b.key("X");
});
test("late reply after navigation, cancellation or manual edit", async () => {
  const { tab } = setup(),
    a = tab(1),
    b = tab(2),
    c = tab(3);
  await wait(20);
  for (const t of [a, b, c]) t.fire("dblclick");
  await wait(12);
  a.location.href += "?page=2";
  a.root.remove();
  b.key("X");
  c.fire("click", { target: c.nodes[0] });
  c.nodes[0].click();
  await wait(800);
  assert.equal(a.value(), "false,false");
  assert.equal(b.value(), "false,false");
  assert.equal(c.value(), "true,false");
});
test("disconnected mock only answers the exact smoke fixture", async () => {
  const { tab, session } = setup(true),
    a = tab(1),
    b = tab(2);
  await wait(20);
  b.root.querySelector("[role=heading]").textContent = "Other";
  a.fire("dblclick");
  b.fire("dblclick");
  await wait(160);
  assert.equal(a.value(), "false,true", JSON.stringify(session));
  assert.equal(b.value(), "false,false");
});

test("bundled persistent mode reuses form session after reload and removes undone answer", async () => {
  const { tab, local, session } = setup(false, true);
  const entry = () => Object.values(local.formSessions || {})[0];
  const fill = async (id) => {
    const page = tab(id);
    await wait(25);
    page.fire("dblclick");
    for (let i = 0; i < 80 && !entry()?.history.length; i++) await wait(50);
    assert.equal(entry()?.history.length, 1, JSON.stringify(session));
    assert.equal(page.value(), "false,true");
    return page;
  };
  const a = await fill(1);
  const id = entry().session;
  a.key("Z");
  await wait(120);
  assert.equal(entry().history.length, 0);
  await fill(2);
  assert.equal(entry().session, id);
});

test("single path replaces the previous path only after validation and can be disabled", async () => {
  const local = {
    settings: {
      kb: "legacy",
      kbMode: "full",
      context: true,
      persistent: true,
      model: "demo",
    },
  };
  const runtime = {
    id: "ext",
    getURL: (x) => "chrome-extension://ext/" + x,
    onMessage: hook(),
    onConnect: hook(),
    sendNativeMessage: async (_, msg) => {
      assert.equal(msg.action, "checkPath");
      return msg.path === "/missing"
        ? { ok: false, error: "FOLDER_UNAVAILABLE" }
        : { ok: true, count: 2 };
    },
  };
  run("worker", {
    chrome: {
      runtime,
      storage: {
        local: {
          setAccessLevel() {},
          get: async () => structuredClone(local),
          set: async (x) => Object.assign(local, structuredClone(x)),
        },
        session: { get: async () => ({}) },
      },
      tabs: { query: async () => [] },
    },
  });
  const call = (m, url = runtime.getURL("settings.html")) =>
    new Promise((resolve) =>
      runtime.onMessage.fire(m, { id: "ext", url }, resolve),
    );
  const { settings } = await call({ action: "get" });
  assert.equal(settings.folderPath, "");
  assert.equal(settings.kbMode, "search");
  assert.equal(settings.model, "demo");
  assert.equal(settings.persistent, true);
  assert.ok(!("kb" in settings || "context" in settings));
  const save = (folderPath) =>
    call({ action: "save", settings: { ...settings, folderPath } });
  assert.equal((await save("/first")).count, 2);
  assert.equal((await save("/missing")).error, "FOLDER_UNAVAILABLE");
  assert.equal(local.settings.folderPath, "/first");
  assert.equal((await save("/second")).ok, true);
  assert.equal(local.settings.folderPath, "/second");
  assert.equal(
    (
      await call(
        { action: "save", settings },
        "https://docs.google.com/forms/d/demo/preview",
      )
    ).ok,
    false,
  );
  assert.equal((await save("")).ok, true);
  assert.equal(local.settings.folderPath, "");
});

test("settings expose one path, retain persistence and save without a library name", async () => {
  const { storedConfig } = await import("../src/schema.js");
  const settings = storedConfig({
    provider: "mock",
    persistent: true,
    kb: "1",
    context: false,
  });
  const { document } = parseHTML(
    fs.readFileSync("dist/extension/settings.html", "utf8"),
  );
  const get = (id) => document.getElementById(id);
  for (const id of [
    "folder",
    "index",
    "delete",
    "kb",
    "name",
    "context",
    "bindPath",
  ])
    assert.equal(get(id), null);
  for (const select of document.querySelectorAll("select"))
    Object.defineProperty(select, "value", { writable: true, value: "" });
  const sent = [];
  run("settings", {
    document,
    chrome: {
      storage: { onChanged: hook() },
      runtime: {
        sendMessage: async (m) => {
          sent.push(m);
          if (m.action === "get") return { settings };
          if (m.action === "status")
            return { ok: true, catalog: [], state: "READY" };
          return { ok: true, count: 7 };
        },
      },
    },
  });
  await wait(10);
  assert.equal(get("persistent").checked, true);
  assert.equal(get("folderPath").value, "");
  get("folderPath").value = " ~/Documents/notes ";
  await get("save").onclick();
  assert.equal(sent.at(-1).settings.folderPath, "~/Documents/notes");
  assert.equal(sent.at(-1).settings.persistent, true);
  assert.match(get("notice").textContent, /7 份/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { sessions } from "../src/sessions.js";

test("sessions survive restarts, isolate scopes, remove edits and reject late writes", async () => {
  const data = { settings: {}, other: 1 };
  const storage = {
    get: async () => structuredClone(data),
    set: async (x) => Object.assign(data, structuredClone(x)),
    remove: async (key) => delete data[key],
  };
  const url = "https://docs.google.com/forms/d/demo/viewform";
  const cfg = { persistent: true, folderPath: "course", provider: "plus" };
  let update = sessions(storage);
  const resume = (u = url, c = cfg) => update(u, c, { action: "resume" });
  const { session } = await resume();
  function save(i) {
    const fingerprint = String(i);
    return update(url, cfg, {
      action: "remember",
      session,
      fingerprint,
      record: {
        session,
        fingerprint,
        title: "a".repeat(200),
        answer: ["a"],
        sources: [],
        verified: true,
        time: 1,
      },
    });
  }
  await Promise.all(Array.from({ length: 21 }, (_, i) => save(i)));
  update = sessions(storage);
  const restored = await resume(
    url.replace("viewform", "formResponse") + "?page=2",
  );
  assert.equal(restored.session, session);
  assert.equal(restored.history.length, 20);
  assert.equal(restored.history[0].title.length, 160);
  assert.notEqual(
    (await resume(url.replace("demo", "other"))).session,
    session,
  );
  assert.notEqual(
    (await resume(url, { ...cfg, folderPath: "other" })).session,
    session,
  );
  assert.notEqual(
    (await resume(url, { ...cfg, provider: "gemini" })).session,
    session,
  );
  await update(url, cfg, { action: "drop", session, fingerprint: "1" });
  assert.equal((await resume()).history.length, 19);
  await update(null, null, { action: "clear" });
  assert.deepEqual(data, { settings: {}, other: 1 });
  await assert.rejects(save(42), /SESSION_STALE/);
  assert.notEqual((await resume()).session, session);
  await assert.rejects(
    resume(url, { ...cfg, persistent: false }),
    /SESSION_DISABLED/,
  );
});

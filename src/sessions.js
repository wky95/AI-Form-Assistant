import { prior, ensure } from "./schema.js";

// Serialize read-modify-write operations across tabs, including clear.
export function sessions(storage) {
  let tail = Promise.resolve();
  return function update(url, cfg, message) {
    const operation = tail.then(async () => {
      if (message.action === "clear") return storage.remove("formSessions");
      ensure(cfg.persistent, "SESSION_DISABLED");
      const scope = new URL(url).pathname.replace(
        /\/(viewform|preview|formResponse)$/,
        "",
      );
      const key = JSON.stringify([scope, cfg.folderPath, cfg.provider]);
      const { formSessions = {} } = await storage.get("formSessions");
      const entry = formSessions[key];
      if (message.action === "resume") {
        if (!entry) {
          formSessions[key] = { session: crypto.randomUUID(), history: [] };
          await storage.set({ formSessions });
        }
        return { ok: true, ...formSessions[key] };
      }
      ensure(entry && entry.session === message.session, "SESSION_STALE");
      const records = entry.history.filter(
        (r) => r.fingerprint !== message.fingerprint,
      );
      if (message.action === "remember") {
        const record = prior.parse(message.record);
        ensure(
          record.session === entry.session &&
            record.fingerprint === message.fingerprint,
          "SESSION_STALE",
        );
        records.push({ ...record, title: record.title.slice(0, 160) });
      } else ensure(message.action === "drop", "INVALID");
      entry.history = records.slice(-20);
      await storage.set({ formSessions });
      return { ok: true };
    });
    tail = operation.catch(() => {});
    return operation;
  };
}

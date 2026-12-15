import { logout, login, sessionToken, models, vault } from "./auth.js";
import { index, remove, list } from "./kb.js";
import { solve } from "./engine.js";
import fs from "node:fs";
const [cmd, name, ...paths] = process.argv.slice(2);
try {
  switch (cmd) {
    case "gemini": {
      const value = fs.readFileSync(0, "utf8").trim();
      if (!/^[\w-]{20,200}$/.test(value)) throw Error("KEY_FORMAT");
      vault("gemini", { value, freeUntil: Date.now() + 86400000 });
      console.log("Keychain OK");
      break;
    }
    case "logout":
      await logout();
      break;
    case "login":
      console.log("Continue with ChatGPT");
      console.log(
        (await login())
          ? "Auto-refresh enabled"
          : "No refresh token: manual sign-in required",
      );
    case "models":
      console.table(
        await models(await sessionToken(), AbortSignal.timeout(15000)),
      );
      break;
    case "index":
      console.log(await index(name, paths), "chunks");
      break;
    case "delete":
      remove(name);
      break;
    case "list":
      console.log(list());
      break;
    case "probe": {
      if (
        !["plus", "gemini"].includes(name) ||
        !paths.includes("--confirmed-free")
      )
        throw Error("CONFIRM_FREE");
      const bank = JSON.parse(fs.readFileSync("fixtures/bank.json"));
      let correct = 0;
      for (const { title, expected, images = [] } of bank) {
        const r = await solve(
          {
            action: "answer",
            session: crypto.randomUUID(),
            request: crypto.randomUUID(),
            fingerprint: "probe",
            history: [],
            q: {
              title,
              detail: title,
              images,
              type: "short",
              fields: [
                {
                  label: "",
                  kind: "text",
                  limit: 30,
                  min: "",
                  max: "",
                  pattern: "",
                },
              ],
              options: [],
            },
          },
          {
            provider: name,
            plan: true,
            consent: true,
            model: paths[1] || "",
            effort: paths[2] || "auto",
            verify: false,
          },
          AbortSignal.timeout(120000),
        );
        const ok = r.answer[0] === expected;
        correct += Number(ok);
        console.log(r.model, title, ok ? "PASS" : "FAIL");
      }
      console.log(correct, "/", bank.length);
      break;
    }
    default:
      console.log(
        "Native host starts on demand. Commands: login, models, logout, gemini, probe, index, list, delete",
      );
  }
} catch (e) {
  console.error(
    e.code === "EPERM"
      ? "EPERM"
      : /^[A-Z_]+$/.test(e.message)
        ? e.message
        : "FAILED (network, credentials or local files)",
  );
  process.exitCode = 1;
}

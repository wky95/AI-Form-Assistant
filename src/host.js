import fs from "node:fs";
import { job, config, native, ensure } from "./schema.js";
import { vault, models, sessionToken } from "./auth.js";
import {
  list,
  choose,
  index,
  remove,
  bindFolder,
  chooseFolder,
  lecturePath,
  folderInfo,
} from "./kb.js";
import { solve } from "./engine.js";
const origin = JSON.parse(fs.readFileSync("dist/host.json")).allowed_origins[0];
if (process.argv[2] !== origin) process.exit(1);
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 120000);
process.stdin.on("end", () => {
  controller.abort();
  process.exit(0);
});
function send(obj) {
  clearTimeout(timer);
  const b = Buffer.from(JSON.stringify(obj)),
    h = Buffer.alloc(4);
  h.writeUInt32LE(b.length);
  process.stdout.write(Buffer.concat([h, b]), () => process.exit(0));
}
async function handle(m) {
  const { config: settings, ...body } = m;
  if (["answer", "recheck"].includes(body.action))
    return {
      result: await solve(
        job.parse(body),
        config.parse(settings),
        controller.signal,
      ),
    };
  const x = native.parse(m);
  if (x.action === "bindPath") return bindFolder(x.name, lecturePath(x.path));
  if (x.action === "folder") return bindFolder(x.name, chooseFolder());
  if (x.action === "index") return { chunks: await index(x.name, choose()) };
  if (x.action === "delete") {
    remove(x.name);
    return {};
  }
  let state = "READY",
    catalog = [],
    free = false;
  try {
    free = vault("gemini")?.freeUntil > Date.now();
    catalog = await models(
      await sessionToken(controller.signal),
      AbortSignal.timeout(10000),
    );
  } catch (e) {
    state = /^[A-Z_]+$/.test(e.message) ? e.message : "OFFLINE";
  }
  const libraries = list();
  return {
    state,
    catalog,
    free,
    libraries,
    folders: Object.fromEntries(libraries.map((n) => [n, folderInfo(n)])),
  };
}
let data = Buffer.alloc(0),
  handled = false;
process.stdin.on("data", (part) => {
  if (handled) return;
  data = Buffer.concat([data, part]);
  if (data.length < 4) return;
  const size = data.readUInt32LE();
  if (size > 12000000) return send({ ok: false, error: "SIZE" });
  if (data.length < 4 + size) return;
  handled = true;
  Promise.resolve()
    .then(() => handle(JSON.parse(data.subarray(4).toString())))
    .then((r) => send({ ok: true, ...r }))
    .catch((e) =>
      send({
        ok: false,
        error: controller.signal.aborted
          ? "TIMEOUT"
          : /^[A-Z_0-9]{1,40}$/.test(e.message)
            ? e.message
            : "INVALID",
      }),
    );
});

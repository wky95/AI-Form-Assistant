import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { DOMParser } from "linkedom";
import JSZip from "jszip";
import { ensure } from "./schema.js";
export const base = path.join(
  os.homedir(),
  "Library/Application Support/AI Form Assistant/index",
);
const file = (name, dir) => {
  ensure(/^[\p{L}\d_-]{1,40}$/u.test(name), "NAME");
  return path.join(dir, name + ".json");
};
export const list = (dir = base) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => f.slice(0, -5))
    : [];
export const remove = (name, dir = base) => fs.rmSync(file(name, dir));
export function choose() {
  const script =
    'choose file with prompt "選取講義（可複選）" with multiple selections allowed';
  return execFileSync(
    "/usr/bin/osascript",
    [
      "-e",
      "set xs to " + script,
      "-e",
      'set resultPaths to ""',
      "-e",
      "repeat with x in xs",
      "-e",
      "set resultPaths to resultPaths & POSIX path of x & linefeed",
      "-e",
      "end repeat",
      "-e",
      "return resultPaths",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trimEnd()
    .split("\n");
}
async function pages(f) {
  if (/\.pdf$/i.test(f))
    return JSON.parse(
      execFileSync("./dist/mac", ["pdf", f], { maxBuffer: 30000000 }),
    );
  if (/\.pptx$/i.test(f)) {
    const z = await JSZip.loadAsync(fs.readFileSync(f)),
      out = [];
    for (const k of Object.keys(z.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
      const xml = await z.file(k).async("string");
      const doc = new DOMParser().parseFromString(xml, "text/xml");
      out.push(
        Array.from(doc.getElementsByTagName("a:t"), (n) => n.textContent).join(
          "\n",
        ),
      );
    }
    return out;
  }
  return [fs.readFileSync(f, "utf8")];
}
const terms = (s) => [
  ...new Set(
    s
      .toLowerCase()
      .match(/[a-z0-9]{2,}/gu)
      ?.filter(Boolean) || [],
  ),
  ...new Set([...s.matchAll(/(?=(\p{Script=Han}{2}))/gu)].map((m) => m[1])),
];
const stride = 700;
export function lecturePath(input) {
  const value = input.trim();
  ensure(
    /^(~)?\//.test(value) &&
      !/[\x00-\x1f]/.test(value) &&
      !value.split("/").some((x) => x.startsWith(".")),
    "FOLDER_PATH",
  );
  const root = path.resolve(
    value.startsWith("~/") ? path.join(os.homedir(), value.slice(2)) : value,
  );
  ensure(root !== "/" && root !== os.homedir(), "FOLDER_PATH");
  const stat = fs.lstatSync(root, { throwIfNoEntry: false });
  ensure(
    stat?.isDirectory() && fs.realpathSync(root) === root,
    "FOLDER_UNAVAILABLE",
  );
  return root;
}

export function chooseFolder() {
  try {
    return execFileSync(
      "/usr/bin/osascript",
      [
        "-e",
        'POSIX path of (choose folder with prompt "選擇專用講義資料夾。之後會自動讀取此層的 PDF、PPTX、TXT、MD。")',
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trimEnd();
  } catch {
    throw Error("FOLDER_CANCELLED");
  }
}

function scan(root) {
  try {
    ensure(
      path.isAbsolute(root) && fs.realpathSync(root) === root,
      "FOLDER_UNAVAILABLE",
    );
    const files = [];
    for (const entry of fs.readdirSync(root).sort()) {
      if (entry.startsWith(".") || !/\.(pdf|pptx|md|txt)$/i.test(entry))
        continue;
      const f = path.join(root, entry),
        stat = fs.lstatSync(f, { bigint: true });
      if (stat.isFile())
        files.push([
          entry,
          String(stat.size),
          String(stat.mtimeNs),
          String(stat.ctimeNs),
          String(stat.ino),
        ]);
    }
    return files;
  } catch {
    throw Error("FOLDER_UNAVAILABLE");
  }
}

export async function bindFolder(name, folder, dir = base) {
  ensure(
    !fs.lstatSync(path.resolve(folder)).isSymbolicLink(),
    "FOLDER_UNAVAILABLE",
  );
  const root = fs.realpathSync(folder);
  const files = scan(root);
  ensure(files.length, "FOLDER_EMPTY");
  const chunks = await index(
    name,
    files.map(([x]) => path.join(root, x)),
    dir,
    { root, files },
  );
  return { chunks, folder: path.basename(root), count: files.length };
}

export function folderInfo(name, dir = base) {
  try {
    const { source } = JSON.parse(fs.readFileSync(file(name, dir)));
    if (source)
      return { folder: path.basename(source.root), count: source.files.length };
  } catch {}
}

export async function refreshFolder(name, dir = base) {
  if (!name) return;
  const { source } = JSON.parse(fs.readFileSync(file(name, dir)));
  if (!source) return;
  if (JSON.stringify(scan(source.root)) !== JSON.stringify(source.files))
    await bindFolder(name, source.root, dir);
}

export async function index(name, paths, dir = base, source) {
  const chunks = [],
    postings = Object.create(null);
  async function walk(f) {
    const stat = fs.lstatSync(f);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      for (const x of fs.readdirSync(f))
        if (!x.startsWith(".")) await walk(path.join(f, x));
      return;
    }
    if (!stat.isFile() || !/\.(pdf|pptx|md|txt)$/i.test(f)) return;
    ensure(stat.size <= 50000000, "FILE_SIZE");
    const content = await pages(f);
    ensure(
      content.some((x) => x.trim()),
      "NO_TEXT",
    );
    content.forEach((s, i) => {
      let chapter = s.trim().split("\n")[0].slice(0, 80);
      for (let j = 0; j < s.length; j += stride) {
        const body = s.slice(j, j + 800);
        chapter = body.match(/^#{1,6} (.+)/m)?.[1].slice(0, 80) || chapter;
        const id =
          chunks.push({ file: path.basename(f), page: i + 1, chapter, body }) -
          1;
        for (const term of terms(body)) (postings[term] ??= []).push(id);
      }
    });
  }
  for (const p of paths) await walk(p);
  ensure(chunks.length, "EMPTY");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dest = file(name, dir),
    tmp = dest + crypto.randomUUID();
  if (source)
    ensure(
      JSON.stringify(scan(source.root)) === JSON.stringify(source.files),
      "FOLDER_CHANGED",
    );
  fs.writeFileSync(tmp, JSON.stringify({ chunks, postings, source }), {
    mode: 0o600,
    flag: "wx",
  });
  fs.renameSync(tmp, dest);
  return chunks.length;
}
export function retrieve(name, s, dir = base) {
  if (!name) return [];
  const { chunks, postings } = JSON.parse(fs.readFileSync(file(name, dir)));
  const scores = new Map();
  for (const t of terms(s)) {
    const ids = Object.hasOwn(postings, t) ? postings[t] : [];
    for (const i of ids)
      scores.set(
        i,
        (scores.get(i) || 0) + Math.log(1 + chunks.length / ids.length),
      );
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([i]) => chunks[i]);
}

// Existing indexes advance 700 UTF-16 units per 800-unit window.
// Each nonempty page ends with a window of at most one stride.
export function fullText(name, dir = base) {
  ensure(name, "KB_REQUIRED");
  const { chunks } = JSON.parse(fs.readFileSync(file(name, dir)));
  ensure(Array.isArray(chunks) && chunks.length, "EMPTY");
  const refs = [];
  let current,
    size = 0;
  for (const { file, page, chapter, body } of chunks) {
    ensure(
      typeof file === "string" &&
        Number.isInteger(page) &&
        page > 0 &&
        typeof chapter === "string" &&
        typeof body === "string" &&
        body.length > 0 &&
        body.length <= 800,
      "KB_INVALID",
    );
    if (!current) {
      current = { file, page, chapter, body: "" };
      refs.push(current);
    }
    ensure(current.file === file && current.page === page, "KB_INVALID");
    const part = body.slice(0, stride);
    size += part.length;
    ensure(size <= 300000, "KB_TOO_LARGE");
    current.body += part;
    if (body.length <= stride) current = undefined;
  }
  ensure(!current, "KB_INVALID");
  return refs;
}

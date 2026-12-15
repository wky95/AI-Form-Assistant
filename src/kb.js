import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { DOMParser } from "linkedom";
import JSZip from "jszip";
import { ensure } from "./schema.js";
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

export function inspectFolder(input) {
  const root = lecturePath(input);
  const files = scan(root);
  ensure(files.length, "FOLDER_EMPTY");
  ensure(
    files.every(([, size]) => Number(size) <= 50000000),
    "FILE_SIZE",
  );
  return { root, files };
}

// Only this request holds the extracted text. Never fall back to an older folder.
export async function references(input, mode, query = "", signal) {
  if (!input) return [];
  const { root, files } = inspectFolder(input);
  const refs = [],
    postings = new Map(),
    wanted = new Set(terms(query));
  let size = 0;
  for (const [file] of files) {
    signal?.throwIfAborted();
    const f = path.join(root, file);
    ensure(
      fs.lstatSync(f).isFile() && fs.realpathSync(f) === f,
      "FOLDER_CHANGED",
    );
    const content = await pages(f);
    ensure(
      content.some((s) => s.trim()),
      "NO_TEXT",
    );
    content.forEach((s, i) => {
      if (!s) return;
      const page = i + 1;
      let chapter = s.trim().split("\n")[0].slice(0, 80);
      if (mode === "full") {
        size += s.length;
        ensure(size <= 300000, "KB_TOO_LARGE");
        refs.push({ file, page, chapter, body: s });
        return;
      }
      for (let j = 0; j < s.length; j += stride) {
        const body = s.slice(j, j + 800);
        chapter = body.match(/^#{1,6} (.+)/m)?.[1].slice(0, 80) || chapter;
        const id = refs.push({ file, page, chapter, body }) - 1;
        for (const term of terms(body)) {
          if (!wanted.has(term)) continue;
          if (!postings.has(term)) postings.set(term, []);
          postings.get(term).push(id);
        }
      }
    });
  }
  ensure(
    JSON.stringify(scan(root)) === JSON.stringify(files),
    "FOLDER_CHANGED",
  );
  if (mode === "full") return refs;
  const scores = new Map();
  for (const ids of postings.values()) {
    const weight = Math.log(1 + refs.length / ids.length);
    for (const id of ids) scores.set(id, (scores.get(id) || 0) + weight);
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => refs[id]);
}

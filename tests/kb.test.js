import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import JSZip from "jszip";
import { fullText, index, remove, retrieve, list } from "../src/kb.js";
test("PDFKit, PPTX, TXT and Markdown retrieval, replacement and deletion", async (t) => {
  const dir = fs.mkdtempSync("/tmp/afa-kb-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dest = dir + "/db";
  fs.writeFileSync(dir + "/a.txt", "electromagnetics");
  fs.writeFileSync(dir + "/b.md", "# 第一章\n快取記憶體");
  const zip = new JSZip();
  zip.file("ppt/slides/slide2.xml", "<p:sld><a:t>Capacitance</a:t></p:sld>");
  zip.file("ppt/slides/slide1.xml", "<p:sld><a:t>Test</a:t></p:sld>");
  fs.writeFileSync(
    dir + "/deck.pptx",
    await zip.generateAsync({ type: "nodebuffer" }),
  );
  fs.writeFileSync(
    dir + "/p.pdf",
    execFileSync("/usr/sbin/cupsfilter", ["-i", "text/plain", "-"], {
      input: "Rutherford atom",
      stdio: ["pipe", "pipe", "ignore"],
    }),
  );
  await index("test", [dir], dest);
  assert.deepEqual(list(dest), ["test"]);
  for (const [s, f, page] of [
    ["快取", "b.md", 1],
    ["Rutherford", "p.pdf", 1],
    ["electromagnetics", "a.txt", 1],
    ["capacitance", "deck.pptx", 2],
  ]) {
    const [hit] = retrieve("test", s, dest);
    assert.equal(hit.file, f);
    assert.equal(hit.page, page);
  }
  assert.deepEqual(
    fullText("test", dest)
      .filter((r) => r.file === "deck.pptx")
      .map((r) => r.page),
    [1, 2],
  );
  await index("test", [dir + "/a.txt"], dest);
  assert.deepEqual(retrieve("test", "Rutherford", dest), []);
  remove("test", dest);
  assert.deepEqual(list(dest), []);
});

test("full text preserves overlapping windows, Unicode and same-name files", async (t) => {
  const dir = fs.mkdtempSync("/tmp/afa-full-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const texts = [
    "甲".repeat(699) + "🌊" + "b".repeat(900),
    "c".repeat(700),
    "d".repeat(701),
    "e",
  ];
  const files = texts.map((s, i) => {
    fs.mkdirSync(dir + "/" + i);
    const f = dir + "/" + i + "/notes.txt";
    fs.writeFileSync(f, s);
    return f;
  });
  await index("test", files, dir);
  assert.deepEqual(
    fullText("test", dir).map((r) => r.body),
    texts,
  );
  assert.deepEqual(retrieve("test", "unrelated", dir), []);
  assert.throws(() => fullText("", dir), /KB_REQUIRED/);
  fs.writeFileSync(files[0], "a ".repeat(150001));
  await index("test", [files[0]], dir);
  assert.throws(() => fullText("test", dir), /KB_TOO_LARGE/);
});

test("linked folder syncs changes before use, excludes unrelated files and fails closed", async (t) => {
  const { bindFolder, refreshFolder, folderInfo } =
    await import("../src/kb.js");
  const dir = fs.mkdtempSync("/tmp/afa-sync-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = dir + "/lectures",
    db = dir + "/db";
  fs.mkdirSync(root + "/sub", { recursive: true });
  for (const f of ["sub/private.txt", ".hidden.md", "ignore.jpg"])
    fs.writeFileSync(root + "/" + f, "private");
  fs.symlinkSync(root + "/.hidden.md", root + "/link.md");
  await assert.rejects(bindFolder("test", root, db), /FOLDER_EMPTY/);
  fs.writeFileSync(root + "/a.txt", "alpha");
  await bindFolder("test", root, db);
  assert.deepEqual(folderInfo("test", db), { folder: "lectures", count: 1 });
  fs.writeFileSync(root + "/a.txt", "beta");
  fs.writeFileSync(root + "/b.md", "gamma");
  await refreshFolder("test", db);
  assert.deepEqual(
    fullText("test", db).map((r) => r.body),
    ["beta", "gamma"],
  );
  fs.unlinkSync(root + "/a.txt");
  await refreshFolder("test", db);
  assert.deepEqual(retrieve("test", "beta", db), []);
  fs.unlinkSync(root + "/b.md");
  await assert.rejects(refreshFolder("test", db), /FOLDER_EMPTY/);
  fs.renameSync(root, root + "2");
  await assert.rejects(refreshFolder("test", db), /FOLDER_UNAVAILABLE/);
});

test("typed paths are restricted to explicit folders and never taken from a question", async (t) => {
  const { lecturePath } = await import("../src/kb.js");
  const { native } = await import("../src/schema.js");
  const dir = fs.mkdtempSync("/private/tmp/afa-path-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = dir + "/測試 data";
  fs.mkdirSync(root);
  fs.symlinkSync(root, dir + "/alias");
  fs.writeFileSync(root + "/a.txt", "ok");
  assert.equal(lecturePath(root + "/"), root);
  for (const p of [
    "",
    "relative",
    "/",
    "~/",
    dir + "/alias",
    dir + "/../",
    root + "/a.txt",
    root + "/.private",
    dir + "/missing",
  ])
    assert.throws(() => lecturePath(p));
  assert.ok(
    native.safeParse({ action: "bindPath", name: "demo", path: root }).success,
  );
  assert.equal(
    native.safeParse({ action: "folder", name: "demo", path: root }).success,
    false,
  );
});

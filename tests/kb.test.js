import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import JSZip from "jszip";
import { references, inspectFolder } from "../src/kb.js";
test("PDFKit, PPTX, TXT and Markdown retrieval, replacement and deletion", async (t) => {
  const dir = fs.mkdtempSync("/private/tmp/afa-kb-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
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
  for (const [s, f, page] of [
    ["快取", "b.md", 1],
    ["Rutherford", "p.pdf", 1],
    ["electromagnetics", "a.txt", 1],
    ["capacitance", "deck.pptx", 2],
  ]) {
    const [hit] = await references(dir, "search", s);
    assert.equal(hit.file, f);
    assert.equal(hit.page, page);
  }
  assert.deepEqual(
    (await references(dir, "full"))
      .filter((r) => r.file === "deck.pptx")
      .map((r) => r.page),
    [1, 2],
  );
  fs.unlinkSync(dir + "/p.pdf");
  assert.deepEqual(await references(dir, "search", "Rutherford"), []);
});

test("full text preserves Unicode and does not duplicate window boundaries", async (t) => {
  const dir = fs.mkdtempSync("/private/tmp/afa-full-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const texts = [
    "甲".repeat(699) + "🌊" + "b".repeat(900),
    "c".repeat(700),
    "d".repeat(701),
    "e",
  ];
  const files = texts.map((s, i) => {
    const f = dir + "/" + i + ".txt";
    fs.writeFileSync(f, s);
    return f;
  });
  assert.deepEqual(
    (await references(dir, "full")).map((r) => r.body),
    texts,
  );
  assert.deepEqual(await references(dir, "search", "unrelated"), []);
  assert.deepEqual(await references("", "full"), []);
  fs.writeFileSync(files[0], "a ".repeat(150001));
  await assert.rejects(references(dir, "full"), /KB_TOO_LARGE/);
});
test("single folder reads edits directly without writing an index or mixing folders", async (t) => {
  const dir = fs.mkdtempSync("/private/tmp/afa-sync-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = dir + "/lectures";
  fs.mkdirSync(root + "/sub", { recursive: true });
  for (const f of ["sub/private.txt", ".hidden.md", "ignore.jpg"])
    fs.writeFileSync(root + "/" + f, "private");
  fs.symlinkSync(root + "/.hidden.md", root + "/link.md");
  await assert.rejects(references(root, "full"), /FOLDER_EMPTY/);
  fs.writeFileSync(root + "/a.txt", "alpha");
  await references(root, "full");
  assert.equal(inspectFolder(root).files.length, 1);
  fs.writeFileSync(dir + "/other.txt", "other");
  assert.deepEqual(
    (await references(dir, "full")).map((x) => x.body),
    ["other"],
  );
  assert.deepEqual(fs.readdirSync(dir).sort(), ["lectures", "other.txt"]);
  fs.writeFileSync(root + "/a.txt", "beta");
  fs.writeFileSync(root + "/b.md", "gamma");
  assert.deepEqual(
    (await references(root, "full")).map((r) => r.body),
    ["beta", "gamma"],
  );
  fs.unlinkSync(root + "/a.txt");
  assert.deepEqual(await references(root, "search", "beta"), []);
  fs.unlinkSync(root + "/b.md");
  await assert.rejects(references(root, "full"), /FOLDER_EMPTY/);
  fs.renameSync(root, root + "2");
  await assert.rejects(references(root, "full"), /FOLDER_UNAVAILABLE/);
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
  assert.ok(native.safeParse({ action: "checkPath", path: root }).success);
  assert.equal(
    native.safeParse({ action: "folder", name: "demo", path: root }).success,
    false,
  );
});

test("retired library commands cannot trigger file pickers or erase old indexes", async () => {
  const { native, storedConfig } = await import("../src/schema.js");
  for (const action of ["bindPath", "folder", "index", "delete", "list"])
    assert.equal(native.safeParse({ action, name: "old" }).success, false);
  assert.equal(storedConfig({ context: true, kb: "old" }).persistent, false);
});

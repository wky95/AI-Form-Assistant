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

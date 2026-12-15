import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

test("host registration uses a self-tested independent runtime", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "afa home "));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  execFileSync("./scripts/install-host.sh", { env: { ...process.env, HOME: home } });
  const base = path.join(home, "Library/Application Support");
  const name = process.env.AFA_BRAVE === "1" ? "local.ai_form_assistant_brave" : "local.ai_form_assistant";
  const file = path.join(base, "Google/Chrome/NativeMessagingHosts", name + ".json");
  const host = JSON.parse(fs.readFileSync(file));
  assert.ok(host.path.startsWith(base + "/AI Form Assistant/host."));
  assert.deepEqual(host.allowed_origins, JSON.parse(fs.readFileSync("dist/host.json")).allowed_origins);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

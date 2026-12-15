#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
base="$HOME/Library/Application Support"
hosts="$base/Google/Chrome/NativeMessagingHosts"
mkdir -p "$base/AI Form Assistant" "$hosts"
runtime=$(mktemp -d "$base/AI Form Assistant/host.XXXXXXXX")
mkdir "$runtime/dist" "$runtime/src"
cp start.sh package.json "$runtime/"
cp src/{auth,engine,host,kb,providers,schema}.js "$runtime/src/"
cp dist/{mac,node-path} "$runtime/dist/"
cp -R node_modules "$runtime/"
node --input-type=module - "$runtime" "$hosts" <<'JS'
import fs from "node:fs";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const [, , dir, hosts] = process.argv;
const manifest = JSON.parse(fs.readFileSync("dist/host.json"));
manifest.path = dir + "/start.sh";
const body = JSON.stringify(manifest, null, 2);
fs.writeFileSync(dir + "/dist/host.json", body);
// Invalid empty request checks framing without touching Keychain or a provider.
const child = spawn(manifest.path, [manifest.allowed_origins[0]], {cwd: "/", timeout: 10000});
const chunks = [];
child.stdout.on("data", c => chunks.push(c));
child.stderr.pipe(process.stderr);
child.stdin.write(Buffer.from([2,0,0,0,123,125]));
const code = await new Promise(resolve => child.on("close", resolve));
assert.equal(code, 0);
const b = Buffer.concat(chunks);
assert.equal(b.readUInt32LE(), b.length - 4);
assert.deepEqual(JSON.parse(b.subarray(4)), {ok:false,error:"INVALID"});
assert.ok(["local.ai_form_assistant","local.ai_form_assistant_brave"].includes(manifest.name));
const target = hosts + "/" + manifest.name + ".json";
fs.writeFileSync(target + "." + process.pid, body, {flag:"wx",mode:0o600});
fs.renameSync(target + "." + process.pid, target);
console.log("Host self-test passed. Chrome manifest installed.");
JS

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sessionToken, resource } from "../src/auth.js";
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "afa-auth-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let record = {
    client: "test-client",
    sub: "example",
    token: "old",
    expires: 1,
    refresh: "previous",
  };
  return {
    dir,
    store: (key, data) => {
      assert.equal(key, "plus");
      if (data !== undefined) record = data;
      return record;
    },
  };
}
test("rotating refresh serialized across independent connections", async (t) => {
  const ctx = fixture(t);
  let calls = 0;
  ctx.transport = async (url, opts) => {
    calls++;
    assert.equal(url, "https://auth.openai.com/api/accounts/oauth/token");
    assert.equal(opts.redirect, "error");
    assert.deepEqual(Object.fromEntries(opts.body), {
      grant_type: "refresh_token",
      client_id: "test-client",
      refresh_token: "previous",
      resource,
    });
    await new Promise((r) => setTimeout(r, 30));
    return Response.json({
      access_token: "new",
      refresh_token: "replacement",
      expires_in: 3600,
    });
  };
  assert.deepEqual(
    await Promise.all([sessionToken(null, ctx), sessionToken(null, ctx)]),
    ["new", "new"],
  );
  assert.equal(ctx.store("plus").refresh, "replacement");
  assert.equal(await sessionToken(null, ctx), "new");
  assert.equal(calls, 1);
});
test("legacy and cancelled sessions never make a request", async (t) => {
  const ctx = fixture(t);
  ctx.transport = () => assert.fail();
  await assert.rejects(sessionToken(AbortSignal.abort(), ctx), /abort/i);
  delete ctx.store("plus").refresh;
  await assert.rejects(sessionToken(null, ctx), /EXPIRED/);
});
test("transient failures retain session, invalid grant requires login", async (t) => {
  const ctx = fixture(t);
  for (const [status, body, msg] of [
    [503, {}, /REFRESH_FAILED/],
    [
      200,
      { access_token: "bad", expires_in: 3600, scope: "openid" },
      /PLAN_DISABLED/,
    ],
    [200, {}, /TOKEN/],
    [400, { error: "invalid_grant" }, /LOGIN_REQUIRED/],
  ]) {
    ctx.transport = async () => Response.json(body, { status });
    await assert.rejects(sessionToken(null, ctx), msg);
    assert.equal(
      ctx.store("plus").refresh,
      status === 400 ? undefined : "previous",
    );
  }
});
test("near expiry retains previous refresh when no replacement issued", async (t) => {
  const ctx = fixture(t);
  ctx.store("plus").expires = Date.now() + 45000;
  ctx.transport = async () =>
    Response.json({ access_token: "new", expires_in: 3600 });
  assert.equal(await sessionToken(null, ctx), "new");
  assert.equal(ctx.store("plus").refresh, "previous");
});

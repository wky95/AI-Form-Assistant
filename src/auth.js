import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ensure } from "./schema.js";
export const resource = "https://api.openai.com/v1";
const issuer = "https://auth.openai.com";
export function vault(key, data) {
  const p = spawnSync(
    "./dist/mac",
    [data === null ? "delete" : data ? "set" : "get", key],
    { input: data ? JSON.stringify(data) : undefined, encoding: "utf8" },
  );
  ensure(p.status === 0, "KEYCHAIN");
  return p.stdout ? JSON.parse(p.stdout) : null;
}
const rand = () => randomBytes(32).toString("base64url");
export function authorize(port, host, client) {
  const state = rand(),
    nonce = rand(),
    verifier = rand(),
    redirect_uri = "http://127.0.0.1:" + port + "/auth/callback";
  const params = new URLSearchParams({
    client_id: client || "dynamic_agent_client",
    ...(client ? {} : { agent_name_hint: "AI Form Assistant" }),
    ext_agent_host_id: host,
    response_type: "code",
    redirect_uri,
    resource,
    scope:
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return {
    state,
    nonce,
    verifier,
    redirect_uri,
    url: issuer + "/api/accounts/authorize?" + params,
  };
}
export function validateCallback(q, state, client) {
  ensure(
    q.get("state") === state && !q.has("error") && q.get("code"),
    "DENIED",
  );
  const id = q.get("client_id") || client;
  ensure(
    id && id !== "dynamic_agent_client" && (!client || id === client),
    "CLIENT",
  );
  return id;
}
export async function identity(jwt, keys, id, nonce, old) {
  const { payload } = await jwtVerify(jwt, keys, {
    issuer,
    audience: id,
    requiredClaims: ["sub", "exp", "nonce"],
  });
  ensure(
    payload.nonce === nonce && (!old || old.sub === payload.sub),
    "IDENTITY",
  );
  return payload.sub;
}
export async function login() {
  const saved = vault("host"),
    host = saved || "urn:uuid:" + crypto.randomUUID();
  if (!saved) vault("host", host);
  const old = vault("plus"),
    client = old?.client || vault("registration");
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port,
    auth = authorize(port, host, client);
  let timer;
  try {
    const q = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error("TIMEOUT")), 180000);
      server.on("request", (req, res) => {
        const u = new URL(req.url, auth.redirect_uri);
        if (
          req.method !== "GET" ||
          req.headers.host !== "127.0.0.1:" + port ||
          u.pathname !== "/auth/callback" ||
          u.searchParams.get("state") !== auth.state
        ) {
          res.writeHead(400);
          res.end();
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/plain",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        });
        res.end("Return to Terminal to check authorization.");
        resolve(u.searchParams);
      });
      ensure(spawnSync("/usr/bin/open", [auth.url]).status === 0, "OPEN");
    });
    const id = validateCallback(q, auth.state, client);
    vault("registration", id);
    const res = await fetch(issuer + "/api/accounts/oauth/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: q.get("code"),
        client_id: id,
        code_verifier: auth.verifier,
        resource,
        redirect_uri: auth.redirect_uri,
      }),
    });
    ensure(res.ok, "TOKEN");
    const t = await res.json();
    const discovery = await (
      await fetch(issuer + "/.well-known/openid-configuration", {
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      })
    ).json();
    ensure(
      discovery.issuer === issuer &&
        new URL(discovery.jwks_uri).origin === issuer,
      "ISSUER",
    );
    const sub = await identity(
      t.id_token,
      createRemoteJWKSet(new URL(discovery.jwks_uri)),
      id,
      auth.nonce,
      old,
    );
    ensure(
      t.access_token &&
        ["resource.invoke", "chatgpt.tokens.use.direct"].every((s) =>
          t.scope?.split(" ").includes(s),
        ),
      "PLAN_DISABLED",
    );
    const record = tokenSet(t, { client: id, sub });
    await sessionLock(() => {
      ensure(vault("plus")?.token === old?.token, "SESSION_CHANGED");
      vault("plus", record);
    });
    return !!record.refresh;
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}
export function access(record) {
  ensure(record?.token, "LOGIN_REQUIRED");
  ensure(record.expires > Date.now() + 30000, "EXPIRED");
  return record.token;
}
export async function models(token, signal) {
  const res = await fetch(resource + "/models", {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    signal,
  });
  ensure(
    res.ok,
    res.status === 429
      ? "PLUS_LIMIT"
      : res.status === 401
        ? "EXPIRED"
        : "CATALOG",
  );
  return (await res.json()).models
    .filter((m) => m.visibility === "list" && /^[\w.-]+$/.test(m.slug))
    .map((m) => ({
      slug: m.slug,
      name: m.display_name || m.slug,
      efforts: (m.supported_reasoning_levels || []).map((l) => l.effort || l),
    }));
}

// SQLite supplies a crash-released process lock. No credential is written to it.
const lockDir = path.join(
  os.homedir(),
  "Library/Application Support/AI Form Assistant",
);
async function sessionLock(fn, signal, dir = lockDir) {
  const { DatabaseSync } = await import("node:sqlite");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, "session-lock.sqlite"));
  try {
    const deadline = Date.now() + 25000;
    for (;;) {
      signal?.throwIfAborted();
      try {
        db.exec("BEGIN IMMEDIATE");
        break;
      } catch (e) {
        ensure(e.errcode === 5 && Date.now() < deadline, "SESSION_BUSY");
        await wait(75, undefined, { signal: signal ?? undefined });
      }
    }
    return await fn();
  } finally {
    db.close();
  }
}
export async function logout() {
  await sessionLock(() => {
    vault("plus", null);
    vault("gemini", null);
  });
}
function tokenSet(t, previous) {
  const refresh =
    t.refresh_token === undefined ? previous.refresh : t.refresh_token;
  ensure(
    typeof t.access_token === "string" &&
      /^\S+$/.test(t.access_token) &&
      Number.isSafeInteger(t.expires_in) &&
      t.expires_in > 30 &&
      (t.token_type === undefined || /^bearer$/i.test(t.token_type)) &&
      (refresh === undefined ||
        (typeof refresh === "string" && /^\S+$/.test(refresh))),
    "TOKEN",
  );
  if (t.scope !== undefined)
    ensure(
      typeof t.scope === "string" &&
        ["resource.invoke", "chatgpt.tokens.use.direct"].every((s) =>
          t.scope.split(" ").includes(s),
        ),
      "PLAN_DISABLED",
    );
  return {
    client: previous.client,
    sub: previous.sub,
    token: t.access_token,
    refresh,
    expires: Date.now() + t.expires_in * 1000,
  };
}
export async function sessionToken(
  signal,
  { store = vault, transport = fetch, dir = lockDir } = {},
) {
  signal?.throwIfAborted();
  const old = store("plus");
  ensure(old?.token, "LOGIN_REQUIRED");
  if (old.expires > Date.now() + 60000) return access(old);
  if (!old.refresh) return access(old);
  return sessionLock(
    async () => {
      const r = store("plus");
      ensure(r?.token, "LOGIN_REQUIRED");
      ensure(r.client === old.client && r.sub === old.sub, "SESSION_CHANGED");
      if (
        r.token !== old.token ||
        r.refresh !== old.refresh ||
        r.expires > Date.now() + 60000
      )
        return access(r);
      ensure(
        r.client && r.client !== "dynamic_agent_client" && r.sub,
        "CLIENT",
      );
      const timeout = AbortSignal.timeout(20000);
      const res = await transport(issuer + "/api/accounts/oauth/token", {
        method: "POST",
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: r.client,
          refresh_token: r.refresh,
          resource,
        }),
      });
      const t = await res.json().catch(() => null);
      if (!res.ok) {
        const code = typeof t?.error === "string" ? t.error : t?.error?.code;
        if (
          [400, 401, 403].includes(res.status) &&
          [
            "invalid_grant",
            "invalid_refresh_token",
            "token_expired",
            "refresh_token_expired",
            "refresh_token_invalidated",
            "refresh_token_reused",
          ].includes(code)
        ) {
          store("plus", { client: r.client, sub: r.sub });
          throw Error("LOGIN_REQUIRED");
        }
        throw Error(res.status === 429 ? "PLUS_LIMIT" : "REFRESH_FAILED");
      }
      ensure(t && typeof t === "object", "TOKEN");
      const next = tokenSet(t, r);
      store("plus", next);
      signal?.throwIfAborted();
      return access(next);
    },
    signal,
    dir,
  );
}

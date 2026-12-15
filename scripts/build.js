import { build } from "esbuild";
import fs from "node:fs";
import { createHash } from "node:crypto";
const key = fs.readFileSync("scripts/public.txt", "utf8").trim();
const id = createHash("sha256")
  .update(Buffer.from(key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
fs.mkdirSync("dist/extension", { recursive: true });
await build({
  define: {
    __AFA_HOST__: JSON.stringify(
      process.env.AFA_BRAVE === "1"
        ? "local.ai_form_assistant_brave"
        : "local.ai_form_assistant",
    ),
  },
  entryPoints: ["src/content.js", "src/worker.js", "src/settings.js"],
  outdir: "dist/extension",
  bundle: true,
  platform: "browser",
  target: "chrome125",
  minify: true,
});
fs.copyFileSync("src/settings.html", "dist/extension/settings.html");
fs.writeFileSync(
  "dist/extension/manifest.json",
  JSON.stringify(
    {
      manifest_version: 3,
      key,
      name: "AI Form Assistant",
      version: "0.1.5",
      permissions: ["nativeMessaging", "storage"],
      action: { default_popup: "settings.html" },
      options_page: "settings.html",
      background: { service_worker: "worker.js" },
      content_scripts: [
        {
          matches: [
            "https://docs.google.com/forms/d/*/preview*",
            "https://docs.google.com/forms/u/*/d/*/preview*",
            "https://docs.google.com/forms/d/*/viewform*",
            "https://docs.google.com/forms/d/*/formResponse*",
            "https://docs.google.com/forms/u/*/d/*/viewform*",
            "https://docs.google.com/forms/u/*/d/*/formResponse*",
          ],
          js: ["content.js"],
        },
      ],
    },
    null,
    2,
  ),
);
const origin = "chrome-extension://" + id + "/";
fs.writeFileSync(
  "dist/host.json",
  JSON.stringify(
    {
      name:
        process.env.AFA_BRAVE === "1"
          ? "local.ai_form_assistant_brave"
          : "local.ai_form_assistant",
      description: "AI Form Assistant",
      path: process.cwd() + "/start.sh",
      type: "stdio",
      allowed_origins: [origin],
    },
    null,
    2,
  ),
);
console.log("Extension ID", id);

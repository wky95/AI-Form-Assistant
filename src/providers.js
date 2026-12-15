import OpenAI from "openai";
import { vault, sessionToken, models, resource } from "./auth.js";
import { ensure } from "./schema.js";
export const gemModel = "gemini-4-hydrogen";
export function apiFailure(status, provider) {
  if (status === 429) return provider === "plus" ? "PLUS_LIMIT" : "FREE_LIMIT";
  if (status === 401 || status === 403)
    return provider === "plus" ? "EXPIRED" : "KEY_DENIED";
  return status ? "PROVIDER_REJECTED" : "OFFLINE";
}
export async function stream(token, body, signal, transport = fetch) {
  ensure(token, "LOGIN_REQUIRED");
  const sdk = new OpenAI({
    apiKey: token,
    baseURL: resource,
    organization: null,
    project: null,
    maxRetries: 0,
    logLevel: "off",
    fetch: (url, init) => transport(url, { ...init, redirect: "error" }),
  });
  let text = "",
    done = false;
  try {
    const events = await sdk.responses.create(
      { ...body, store: false, stream: true },
      { signal },
    );
    for await (const e of events) {
      if (e.type === "response.output_text.delta") text += e.delta;
      if (e.type === "response.completed") done = true;
      if (e.type === "response.failed" || e.type === "response.incomplete")
        break;
      ensure(text.length < 50000, "LIMIT");
    }
  } catch (e) {
    signal.throwIfAborted();
    throw Error(apiFailure(e.status, "plus"));
  }
  ensure(done && text, "INCOMPLETE");
  return text;
}
// Provider contract: {provider,model,ask({instructions,input,pics,signal}):Promise<string>}
export async function provider(name, cfg, signal) {
  if (name === "mock")
    return {
      provider: name,
      model: "known-fixture",
      async ask({ input }) {
        const q = JSON.parse(input).question;
        ensure(
          q.title.startsWith("[AFA TEST]") && q.title.includes("2 + 2"),
          "MOCK_ONLY",
        );
        return JSON.stringify({
          type: q.type,
          status: "ok",
          answer: q.options.length
            ? q.options.filter((o) => o.label === "4").map((o) => o.id)
            : ["4"],
          sources: [],
          reason: "Mock fixture",
        });
      },
    };
  if (name === "plus") {
    ensure(cfg.plan, "PLAN_CONFIRM");
    const token = await sessionToken(signal),
      catalog = await models(token, signal);
    const selected = cfg.model
      ? catalog.find((m) => m.slug === cfg.model)
      : catalog[0];
    ensure(selected, "MODEL");
    const model = selected.slug;
    const effort = cfg.effort;
    if (effort !== "auto" && selected.efforts.length)
      ensure(selected.efforts.includes(effort), "EFFORT");
    return {
      provider: name,
      model,
      ask: ({ instructions, input, pics, signal }) =>
        stream(
          token,
          {
            model,
            instructions,
            ...(effort === "auto" ? {} : { reasoning: { effort } }),
            input: [
              {
                role: "user",
                content: [
                  { type: "input_text", text: input },
                  ...pics.map((image_url) => ({
                    type: "input_image",
                    image_url,
                  })),
                ],
              },
            ],
          },
          signal,
        ),
    };
  }
  ensure(name === "gemini" && cfg.consent, "CONSENT");
  const key = vault("gemini");
  ensure(key?.freeUntil > Date.now(), "FREE_CONFIRM");
  return {
    provider: name,
    model: gemModel,
    async ask({ instructions, input, pics, signal }) {
      const r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        {
          method: "POST",
          signal,
          redirect: "error",
          headers: {
            "x-goog-api-key": key.value,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: gemModel,
            store: false,
            system_instruction: instructions,
            input: [
              { type: "text", text: input },
              ...pics.map((p) => ({
                type: "image",
                mime_type: p.slice(5, p.indexOf(";")),
                data: p.split(",")[1],
              })),
            ],
          }),
        },
      );
      ensure(r.ok, apiFailure(r.status, name));
      const x = await r.json();
      ensure(x.status === "completed", "INCOMPLETE");
      return (
        x.output_text ||
        x.outputs
          ?.filter((o) => o.type === "text")
          .map((o) => o.text)
          .join("") ||
        x.steps
          ?.filter((o) => o.type === "model_output")
          .flatMap((o) => o.content)
          .filter((o) => o.type === "text")
          .map((o) => o.text)
          .join("")
      );
    },
  };
}

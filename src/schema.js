import { z } from "zod";
export const types = [
  "radio",
  "checkbox",
  "short",
  "paragraph",
  "dropdown",
  "scale",
  "rating",
  "grid",
  "checksGrid",
  "date",
  "time",
  "duration",
];
export const id = z.string().uuid();
const short = z.string().max(512);
export const config = z
  .object({
    provider: z.enum(["plus", "gemini", "mock"]).default("plus"),
    model: z
      .string()
      .regex(/^[\w.-]{0,100}$/)
      .default(""),
    effort: z.enum(["auto", "low", "medium", "high", "xhigh"]).default("high"),
    fallback: z.boolean().default(false),
    consent: z.boolean().default(false),
    plan: z.boolean().default(false),
    verify: z.boolean().default(true),
    search: z.boolean().default(false),
    persistent: z.boolean().default(false),
    double: z.boolean().default(true),
    prompt: z.string().max(2000).default(""),
    language: short.default("依題意"),
    format: short.default("依題意"),
    kbMode: z.enum(["search", "full"]).default("search"),
    folderPath: z.string().trim().max(4096).default(""),
    keys: z
      .array(z.string().regex(/^(?:Alt|Ctrl|Meta)(?:\+Shift)?\+Key[A-Z]$/))
      .length(4)
      .refine((a) => new Set(a).size === 4)
      .default(["Alt+KeyA", "Alt+KeyS", "Alt+KeyZ", "Alt+KeyX"]),
  })
  .strict();
export const question = z
  .object({
    type: z.enum(types),
    title: z.string().min(1).max(8000),
    detail: z.string().max(15000),
    options: z
      .array(
        z
          .object({ id: z.string().regex(/^o\d+$/), label: short, row: short })
          .strict(),
      )
      .max(500),
    fields: z
      .array(
        z
          .object({
            label: short,
            min: short,
            max: short,
            pattern: short,
            kind: short,
            limit: z.number().int(),
          })
          .strict(),
      )
      .max(6),
    images: z
      .array(
        z
          .object({
            for: short,
            alt: short,
            data: z
              .string()
              .max(3000000)
              .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();
export const decision = z
  .object({
    status: z.enum(["ok", "search", "refuse"]),
    type: z.enum(types),
    answer: z.array(z.string().min(1).max(15000)).max(500),
    reason: short,
    sources: z.array(short).max(12),
  })
  .strict();
export const result = decision
  .extend({
    request: id,
    verified: z.boolean(),
    provider: short,
    model: short,
    search: short,
  })
  .strict();
export const prior = z
  .object({
    session: id,
    fingerprint: short,
    title: z.string().max(8000),
    answer: z.array(short).max(100),
    sources: z.array(short).max(12),
    time: z.number(),
    verified: z.literal(true),
  })
  .strict();
export const job = z
  .object({
    action: z.enum(["answer", "recheck"]),
    request: id,
    session: id,
    fingerprint: short,
    q: question,
    history: z.array(prior).max(20),
  })
  .strict()
  .refine((m) => m.history.every((h) => h.session === m.session));
export function storedConfig(value = {}) {
  // Never infer a filesystem path or opt in to retention from legacy settings.
  const { kb, context, ...rest } = value;
  if (kb && !rest.folderPath) rest.kbMode = "search";
  return config.parse(rest);
}
export const native = z.union([
  z
    .object({
      action: z.literal("checkPath"),
      path: z.string().min(1).max(4096),
    })
    .strict(),
  z.object({ action: z.literal("status") }).strict(),
]);
export function ensure(ok, msg = "INVALID") {
  if (!ok) throw Error(msg);
}
export function sensitive(s) {
  return /(?:your (?:full )?(?:name|email|address|phone|opinion|preference|birthday)|i agree|sign here|consent|password|signature|你的看法|姓名|信箱|電子郵件|電話|住址|簽名|簽署|身分證|同意|密碼|你認為|您認為|您的(?:看法|意見|資料|偏好)|個人偏好|出生日期|滿意度)/i.test(
    s,
  );
}
export function check(q, a) {
  ensure(a.type === q.type && a.status === "ok" && a.answer.length, "ABSTAIN");
  const v = a.answer;
  if (q.options.length) {
    ensure(
      new Set(v).size === v.length &&
        v.every((x) => q.options.some((o) => o.id === x)),
      "OPTION",
    );
    if (q.type.endsWith("Grid") || q.type === "grid") {
      for (const row of new Set(q.options.map((o) => o.row))) {
        const n = q.options.filter(
          (o) => o.row === row && v.includes(o.id),
        ).length;
        ensure(q.type === "grid" ? n === 1 : n > 0, "ROW");
      }
      if (/每欄限選一個|one response per column/i.test(q.detail))
        ensure(
          new Set(q.options.filter((o) => v.includes(o.id)).map((o) => o.label))
            .size === v.length,
        );
    } else if (q.type !== "checkbox") ensure(v.length === 1, "COUNT");
    else
      for (const [, mode, n] of q.detail.matchAll(
        /(at least|at most|exactly|至少|最多|正好|恰好|請選擇)\s*(\d+)/gi,
      ))
        ensure(
          /least|至少/i.test(mode)
            ? v.length >= +n
            : /most|最多/i.test(mode)
              ? v.length <= +n
              : v.length === +n,
          "COUNT",
        );
  } else {
    ensure(v.length === q.fields.length && v.length > 0, "FIELDS");
    v.forEach((x, i) => {
      const f = q.fields[i];
      ensure(
        x.trim() &&
          (f.limit < 0 || x.length <= f.limit) &&
          (!["text", "number"].includes(f.kind) || !x.includes("\n")),
        "TEXT",
      );
      if (f.kind === "number" && !["time", "date", "duration"].includes(q.type))
        ensure(
          /^-?\d+(?:\.\d+)?$/.test(x) &&
            (!f.min || +x >= +f.min) &&
            (!f.max || +x <= +f.max),
          "RANGE",
        );
      if (
        ["time", "duration", "date"].includes(q.type) &&
        !["date", "time"].includes(f.kind)
      )
        ensure(
          /^\d+$/.test(x) &&
            (!f.min || +x >= +f.min) &&
            (!f.max || +x <= +f.max),
          "RANGE",
        );
      if (f.kind === "date")
        ensure(
          /^\d{4}-\d\d-\d\d$/.test(x) &&
            new Date(x).toISOString().startsWith(x),
        );
      if (f.kind === "time") ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(x));
      if (["time", "duration"].includes(q.type) && f.kind !== "time")
        ensure(+x <= (i ? 59 : q.type === "duration" ? 72 : 23));
    });
  }
  if (q.type === "date" && q.fields.length === 3) {
    const parts = q.fields.map((f) =>
      /year|年/i.test(f.label)
        ? "y"
        : /month|月/i.test(f.label)
          ? "m"
          : /day|日/i.test(f.label)
            ? "d"
            : "",
    );
    ensure(new Set(parts).size === 3 && !parts.includes(""), "DATE_FIELDS");
    const [y, m, d] = ["y", "m", "d"].map((k) => +v[parts.indexOf(k)]);
    const date = new Date(Date.UTC(y, m - 1, d));
    ensure(
      date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d,
      "DATE_RANGE",
    );
  }
  return a;
}
export function allowed(sender, ext) {
  return (
    sender.id === ext &&
    sender.frameId === 0 &&
    Number.isInteger(sender.tab?.id) &&
    /^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/(?:viewform|preview|formResponse)(?:[?#]|$)/.test(
      sender.url,
    )
  );
}

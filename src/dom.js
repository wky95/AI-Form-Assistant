import { ensure, question, check, sensitive } from "./schema.js";
const item = "[role=listitem]",
  control =
    "input,textarea,select,button,a,[role=button],[role=checkbox],[role=radio],[role=option],[role=listbox],[contenteditable=true],label";
// Forms renders each checkbox as a list item inside the question list item.
function checkboxItem(row) {
  return (
    row.parentElement?.matches("[role=list]") &&
    !row.querySelector(
      "[role=listitem],[role=heading],legend,h2,h3,input:not([type=hidden]),textarea,select,[role=radio],[role=listbox],[contenteditable=true]",
    ) &&
    row.querySelectorAll("[role=checkbox]").length === 1
  );
}
export function questionRoot(target) {
  const row = target?.closest?.(item);
  if (!row || !checkboxItem(row)) return row;
  return row.parentElement.closest(item);
}
export function locate(doc, hover, event) {
  if (event)
    return event.target.closest(control) ? null : questionRoot(event.target);
  const s = doc.getSelection();
  if (s && !s.isCollapsed) {
    if (s.rangeCount !== 1) return null;
    const root = s.getRangeAt(0).commonAncestorContainer;
    return questionRoot(root.nodeType === 1 ? root : root.parentElement);
  }
  return questionRoot(hover);
}
const all = (n, s) => Array.from(n.querySelectorAll(s)),
  txt = (n) => n?.textContent?.trim() || "",
  label = (n) =>
    n.getAttribute("aria-label") || n.getAttribute("data-value") || txt(n);
const inputs =
  "textarea,input:not([type=hidden]):not([type=file]):not([type=submit]):not([type=button])";
function readable(n) {
  const c = n.cloneNode(true);
  for (const x of all(
    c,
    "script,style,input,textarea,[role=listbox],option,[role=alert],[role=button]",
  ))
    x.remove();
  for (const x of all(c, "img"))
    x.replaceWith(" [image " + (x.alt || "") + "] ");
  for (const x of all(c, "div,span,br")) x.after(" ");
  return txt(c).replace(/\s+/g, " ");
}
export function read(root) {
  ensure(
    root?.isConnected &&
      root.matches(item) &&
      all(root, item).every(checkboxItem),
    "AMBIGUOUS",
  );
  const headings = all(root, "[role=heading],legend,h2,h3");
  ensure(
    headings.length === 1 && !root.querySelector("input[type=file]"),
    "UNSUPPORTED",
  );
  const title =
    readable(headings[0]) || (root.querySelector("img") ? "[image]" : "");
  ensure(title && !sensitive(title), "MANUAL");
  const detail = readable(root);
  ensure(!sensitive(detail), "MANUAL");
  ensure(!/upload file|add file|新增檔案|上傳檔案/i.test(detail), "MANUAL");
  const lists = all(root, "[role=listbox],select"),
    list = lists[0];
  let nodes = all(
    root,
    "[role=radio],[role=checkbox],input[type=radio],input[type=checkbox]",
  ).filter((n) => !n.parentElement.closest("[role=radio],[role=checkbox]"));
  const rowsInside = all(root, item);
  if (rowsInside.length)
    ensure(
      rowsInside.length === nodes.length &&
        rowsInside.every(
          (row, i) =>
            row.parentElement === rowsInside[0].parentElement &&
            row.querySelector("[role=checkbox]") === nodes[i],
        ),
      "AMBIGUOUS",
    );
  const fields = all(root, inputs).filter(
    (n) =>
      !n.closest("[role=radio],[role=checkbox],[role=listbox]") &&
      !nodes.includes(n),
  );
  ensure(
    lists.length <= 1 &&
      [!!list, !!nodes.length, !!fields.length].filter(Boolean).length === 1,
    "STRUCTURE",
  );
  let type,
    options = [];
  if (list) {
    type = "dropdown";
    nodes = all(list, "[role=option],option").filter(
      (n) =>
        !n.disabled &&
        n.getAttribute("aria-disabled") !== "true" &&
        (n.getAttribute("data-value") ?? n.getAttribute("value") ?? txt(n)) !==
          "",
    );
    ensure(
      nodes.length && new Set(nodes.map(label)).size === nodes.length,
      "DROPDOWN",
    );
  } else if (nodes.length) {
    const kinds = new Set(nodes.map((n) => n.getAttribute("role") || n.type));
    ensure(kinds.size === 1, "STRUCTURE");
    const multi = kinds.has("checkbox");
    let rows = nodes.map((n) => n.closest("[role=row],tr"));
    if (
      !rows.some(Boolean) &&
      new Set(nodes.map((n) => n.closest("[role=radiogroup],[role=group]")))
        .size > 1
    )
      rows = nodes.map((n) => n.closest("[role=radiogroup],[role=group]"));
    const grid = rows.some(Boolean) && new Set(rows).size > 1;
    if (grid) ensure(rows.every(Boolean), "ROW");
    type = grid
      ? multi
        ? "checksGrid"
        : "grid"
      : multi
        ? "checkbox"
        : /star|heart|星級|顆星|rating|評分/i.test(
              detail + nodes.map(label).join(),
            )
          ? "rating"
          : nodes.length >= 3 && nodes.every((n) => /^\d+$/.test(label(n)))
            ? "scale"
            : "radio";
    options = nodes.map((n, i) => ({
      id: "o" + i,
      label: label(n) || n.value || n.querySelector("img")?.alt || "",
      row: grid
        ? String(rows.indexOf(rows[i])) +
          " " +
          (rows[i].getAttribute("aria-label") ||
            txt(rows[i].querySelector("[role=rowheader],th")) ||
            readable(rows[i]).slice(0, 150))
        : "",
    }));
  } else {
    nodes = fields;
    const hints = fields
      .map((n) =>
        [
          n.type,
          n.getAttribute("aria-label"),
          n.placeholder,
          n.getAttribute("name"),
        ].join(" "),
      )
      .join(" ");
    type = /duration|持續時間|時長|seconds|秒/i.test(hints)
      ? "duration"
      : /date|year|month|日期|年|月/i.test(hints)
        ? "date"
        : /time|hour|minute|小時|分鐘|時間/i.test(hints)
          ? "time"
          : fields[0].matches("textarea")
            ? "paragraph"
            : "short";
    ensure(
      fields.length === 1 || ["date", "time", "duration"].includes(type),
      "FIELDS",
    );
  }
  ensure(
    nodes.every(
      (n) =>
        !n.closest("a,button:not([type=button]),[type=submit],[type=reset]") &&
        !n.disabled &&
        !n.readOnly &&
        n.getAttribute("aria-disabled") !== "true",
    ),
    "DISABLED",
  );
  if (list)
    options = nodes.map((n, i) => ({ id: "o" + i, label: label(n), row: "" }));
  const pics = all(root, "img").map((n) => {
    const opt = nodes.findIndex(
      (o) =>
        o.contains(n) ||
        o.closest("label")?.contains(n) ||
        (o.parentElement === n.parentElement &&
          nodes.filter((k) => k.parentElement === o.parentElement).length ===
            1),
    );
    return {
      n,
      for: opt < 0 ? "question" : "o" + opt,
      alt: n.alt || "",
      src: n.currentSrc || n.src,
    };
  });
  ensure(
    options.every((o) => o.label || pics.some((p) => p.for === o.id)),
    "LABEL",
  );
  ensure(!root.querySelector("canvas,video,iframe"), "MEDIA_UNSUPPORTED");
  const q = question.parse({
    title,
    detail,
    type,
    options,
    fields: fields.map((n) => ({
      label: n.getAttribute("aria-label") || n.placeholder || "",
      kind: n.matches("textarea") ? "textarea" : n.type || "text",
      limit: n.maxLength ?? -1,
      min: n.min || "",
      max: n.max || "",
      pattern: n.pattern || "",
    })),
    images: [],
  });
  const signature = JSON.stringify([
    q,
    pics.map(({ n, ...p }) => p),
    root.getAttribute("data-params"),
    nodes.map((n) => n.getAttribute("data-value")),
  ]);
  return { root, q, nodes, list, pics, signature };
}
export async function images(d) {
  ensure(d.pics.length <= 10, "IMAGE_LIMIT");
  const out = [];
  for (const { n, src, ...p } of d.pics) {
    let data = src;
    if (!src.startsWith("data:image/")) {
      ensure(
        n.complete &&
          n.naturalWidth &&
          n.naturalWidth * n.naturalHeight <= 12000000,
        "IMAGE",
      );
      const canvas = document.createElement("canvas");
      canvas.width = n.naturalWidth;
      canvas.height = n.naturalHeight;
      try {
        canvas.getContext("2d").drawImage(n, 0, 0);
        data = canvas.toDataURL();
      } catch {
        ensure(
          /^https:\/\/([\w-]+\.)*googleusercontent\.com\//.test(src),
          "IMAGE_ORIGIN",
        );
        const res = await fetch(src, {
          credentials: "omit",
          mode: "cors",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        ensure(res.ok, "IMAGE_CORS");
        const blob = await res.blob();
        ensure(blob.size <= 2100000, "IMAGE_SIZE");
        data = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(blob);
        });
      }
    }
    out.push({ ...p, data });
  }
  return question.parse({ ...d.q, images: out });
}
const selected = (n) =>
  n.checked === true ||
  n.selected === true ||
  n.getAttribute("aria-checked") === "true" ||
  n.getAttribute("aria-selected") === "true";
export const snapshot = (d) =>
  d.q.fields.length
    ? d.nodes.map((n) => n.value)
    : d.nodes.flatMap((n, i) => (selected(n) ? ["o" + i] : []));
const equal = (x, y) => JSON.stringify(x) === JSON.stringify(y);
export function unchanged(d, before) {
  const fresh = read(d.root);
  return (
    d.signature === fresh.signature &&
    d.nodes.every((n, i) => fresh.nodes[i] === n) &&
    equal(snapshot(fresh), before)
  );
}
function clearControl(root) {
  return all(root, "[role=button],button[type=button]").find(
    (n) =>
      n.matches("div,span,button[type=button]") &&
      /^(clear selection|清除選取的項目|清除選取項目|清除選擇|清除選取範圍)$/i.test(
        label(n),
      ),
  );
}
const pause = () => new Promise((r) => setTimeout(r, 35));
function input(n, value) {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(n),
    "value",
  )?.set;
  if (setter) setter.call(n, value);
  else n.value = value;
  const textField = n.matches("textarea,input[type=text],input:not([type])");
  const Input = n.ownerDocument?.defaultView?.InputEvent;
  n.dispatchEvent(
    textField && Input
      ? new Input("input", {
          bubbles: true,
          composed: true,
          inputType: value ? "insertReplacementText" : "deleteContentBackward",
          data: value || null,
        })
      : new Event("input", { bubbles: true }),
  );
  n.dispatchEvent(new Event("change", { bubbles: true }));
  n.dispatchEvent(new Event("blur", { bubbles: true }));
  if (textField) n.dispatchEvent(new Event("focusout", { bubbles: true }));
}
async function write(d, v, guard, restoring = false) {
  const { root, nodes, q, list } = d;
  const safe = () =>
    ensure(
      guard() && root.isConnected && nodes.every((n) => root.contains(n)),
      "STALE",
    );
  safe();
  if (q.fields.length)
    nodes.forEach((n, i) => {
      safe();
      input(n, v[i]);
    });
  else if (list) {
    const opt = v.length
      ? nodes[+v[0].slice(1)]
      : list.querySelector('[data-value=""],option[value=""]');
    ensure(opt, "NO_CLEAR");
    if (list.matches("select")) input(list, opt.value);
    else {
      list.click();
      await pause();
      safe();
      opt.click();
    }
  } else {
    const multi = ["checkbox", "checksGrid"].includes(q.type);
    if (
      !multi &&
      snapshot(d).some(
        (x) =>
          !v.some(
            (y) => q.options[+x.slice(1)].row === q.options[+y.slice(1)].row,
          ),
      )
    ) {
      const clear = clearControl(root);
      ensure(clear, "NO_CLEAR");
      clear.click();
      await pause();
    }
    for (const n of nodes) {
      safe();
      const on = v.includes("o" + nodes.indexOf(n));
      if (selected(n) !== on && (multi || on)) n.click();
    }
  }
  await pause();
  safe();
  ensure(
    equal(snapshot(d), v) &&
      (restoring ||
        (!nodes.some(
          (n) =>
            n.validity?.valid === false ||
            n.getAttribute("aria-invalid") === "true",
        ) &&
          !root.querySelector("[aria-invalid=true]"))),
    "WRITE_FAILED",
  );
}
export async function apply(d, before, a, guard = () => true) {
  check(d.q, a);
  ensure(guard() && unchanged(d, before), "STALE");
  // Do not take an irreversible selection when the original row is blank.
  if (
    ["radio", "rating", "scale", "grid"].includes(d.q.type) &&
    d.q.options.some(
      (o) => !before.some((id) => d.q.options[+id.slice(1)].row === o.row),
    )
  )
    ensure(clearControl(d.root), "NO_CLEAR");
  if (d.list && !before.length)
    ensure(
      d.list.querySelector('[data-value=""],option[value=""]'),
      "NO_CLEAR",
    );
  const after = d.q.options.length
    ? d.q.options.map((o) => o.id).filter((id) => a.answer.includes(id))
    : a.answer;
  try {
    await write(d, after, guard);
  } catch (e) {
    if (guard() && d.root.isConnected && !equal(snapshot(d), before))
      await write(d, before, guard, true);
    throw e;
  }
  return {
    after,
    undo: async (g = () => true) => {
      ensure(unchanged(d, after), "STALE");
      await write(d, before, g, true);
    },
  };
}

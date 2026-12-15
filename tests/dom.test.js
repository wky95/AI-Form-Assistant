import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import {
  read,
  images,
  snapshot,
  apply,
  unchanged,
  locate,
} from "../src/dom.js";
import { check } from "../src/schema.js";
import fs from "node:fs";
const { Event } = parseHTML("<html></html>");
globalThis.Event = Event;
const smoke = fs.readFileSync("fixtures/smoke.html", "utf8");
function bind(html) {
  const { document } = parseHTML(
    "<html><body>" +
      html +
      '<div role=listitem><input value="untouched"></div></body></html>',
  );
  const r = document.querySelector("div");
  for (const n of r.querySelectorAll(
    "[role=radio],[role=checkbox],[role=option]",
  ))
    n.onclick = () => {
      const role = n.getAttribute("role"),
        flag = role === "option" ? "aria-selected" : "aria-checked";
      const value = role !== "checkbox" || n.getAttribute(flag) !== "true";
      if (role !== "checkbox")
        for (const x of n.parentElement.querySelectorAll("[role=" + role + "]"))
          x.setAttribute(flag, "false");
      n.setAttribute(flag, String(value));
    };
  if (r.querySelector("[role=button]"))
    r.querySelector("[role=button]").onclick = () =>
      r
        .querySelectorAll("[role=radio]")
        .forEach((x) => x.setAttribute("aria-checked", "false"));
  return r;
}
function root(html, title = "題目 x² + π = ?") {
  return bind(
    "<div role=listitem><div role=heading>" +
      title +
      "</div>" +
      html +
      "<div role=button>Clear selection</div></div>",
  );
}
const choices = (role = "radio", labels = ["B", "A"]) =>
  labels
    .map(
      (x) =>
        '<div role="' +
        role +
        '" aria-label="' +
        x +
        '" aria-checked=false></div>',
    )
    .join("");
const grid = (kind) =>
  ["A", "B"]
    .map(
      (x) => '<div role=row aria-label="' + x + '">' + choices(kind) + "</div>",
    )
    .join("");
const cases = [
  ["radio", choices(), ["o1"]],
  ["checkbox", choices("checkbox"), ["o0", "o1"]],
  ["short", "<input type=text>", ["四"]],
  ["paragraph", "<textarea></textarea>", ["a\nb"]],
  ["scale", choices("radio", [1, 2, 3]), ["o2"]],
  ["rating", choices("radio", ["1 star", "2 stars"]), ["o0"]],
  ["grid", grid("radio"), ["o0", "o3"]],
  ["checksGrid", grid("checkbox"), ["o0", "o1", "o3"]],
  [
    "dropdown",
    '<div role=listbox><div role=option data-value="" aria-selected=true>Choose</div><div role=option data-value=A>A</div></div>',
    ["o0"],
  ],
  ["date", "<input type=date>", ["2024-02-29"]],
  ["time", "<input type=time>", ["17:35"]],
  [
    "duration",
    "<input type=number aria-label=hour><input type=number aria-label=minute><input type=number aria-label=seconds>",
    ["1", "23", "45"],
  ],
];
for (const [type, html, answer] of cases)
  test("roundtrip " + type, async () => {
    const d = read(root(html)),
      before = snapshot(d);
    assert.equal(d.q.type, type);
    assert.match(d.q.title, /x² \+ π/);
    const tx = await apply(d, before, { type, status: "ok", answer });
    assert.deepEqual(snapshot(d), answer);
    await tx.undo();
    assert.deepEqual(snapshot(d), before);
    assert.equal(
      d.root.nextElementSibling.firstElementChild.value,
      "untouched",
    );
  });
test("real preview shape + reordered options", async () => {
  for (const html of [
    smoke,
    smoke
      .replaceAll('aria-label="4"', 'aria-label="X"')
      .replaceAll('aria-label="3"', 'aria-label="4"')
      .replaceAll('aria-label="X"', 'aria-label="3"'),
  ]) {
    const d = read(bind(html)),
      id = d.q.options.find((o) => o.label === "4").id;
    const tx = await apply(d, [], {
      type: "radio",
      status: "ok",
      answer: [id],
    });
    await tx.undo();
    assert.deepEqual(snapshot(d), []);
  }
});
test("question and option image ownership", async () => {
  const data = JSON.parse(fs.readFileSync("fixtures/bank.json")).at(-1)
    .images[0].data;
  const img = '<img src="' + data + '">';
  const q = await images(
    read(
      root(
        "<label>" +
          choices("radio", ["a"]) +
          img +
          "</label>" +
          choices("radio", ["b"]),
        "公式" + img,
      ),
    ),
  );
  assert.deepEqual(
    q.images.map((x) => x.for),
    ["question", "o0"],
  );
});
test("stale user edit, page branch or changed options", async () => {
  for (const mutate of [
    (d) => d.nodes[0].click(),
    (d) => d.root.remove(),
    (d) => d.nodes[0].setAttribute("aria-label", "altered"),
  ]) {
    const d = read(root(choices()));
    mutate(d);
    await assert.rejects(
      apply(d, [], { type: "radio", status: "ok", answer: ["o1"] }),
    );
    assert.equal(d.nodes[1].getAttribute("aria-checked"), "false");
  }
});
test("partial failure rolls back", async () => {
  const d = read(root(choices("checkbox")));
  d.nodes[1].onclick = null;
  await assert.rejects(
    apply(d, [], { type: "checkbox", status: "ok", answer: ["o0", "o1"] }),
  );
  assert.deepEqual(snapshot(d), []);
});
test("ambiguous selection / input double click / changed DOM / upload", () => {
  const r = root("<input>");
  assert.equal(locate(null, null, { target: r.querySelector("input") }), null);
  assert.equal(
    locate(
      {
        getSelection: () => ({
          rangeCount: 1,
          getRangeAt: () => ({ commonAncestorContainer: r.parentElement }),
        }),
      },
      r,
    ),
    null,
  );
  for (const h of [
    "<input type=file>",
    "<div role=heading>two</div>",
    "<input><textarea></textarea>",
  ])
    assert.throws(() => read(root(h)));
});
test("invalid ID, count, date, grid", () => {
  for (const [i, answer] of [
    [0, ["o2"]],
    [0, ["o0", "o1"]],
    [9, ["2024-02-31"]],
    [6, ["o0", "o1"]],
    [11, ["1", "60", "5"]],
  ]) {
    const q = read(root(cases[i][1])).q;
    assert.throws(() => check(q, { status: "ok", type: q.type, answer }));
  }
});
test("decline irreversible choice and preserve manual change before undo", async () => {
  const d = read(root(choices()));
  d.root.querySelector("[role=button]").remove();
  const a = { status: "ok", type: "radio", answer: ["o1"] };
  await assert.rejects(apply(read(d.root), [], a), /NO_CLEAR/);
  const second = read(root(choices()));
  const tx = await apply(second, [], a);
  second.nodes[0].click();
  await assert.rejects(tx.undo(), /STALE/);
  assert.deepEqual(snapshot(second), ["o0"]);
});
test("Chinese Google Forms input hint is not a personal identity request", () => {
  assert.equal(
    read(root("<input type=text><span>您的回答</span>")).q.type,
    "short",
  );
  assert.throws(() => read(root("<input type=text>", "您的姓名")));
});

const wrapped = (v) =>
  "<div role=listitem><label>" + choices("checkbox", [v]) + "</label></div>";
test("Forms nested checkbox list targets one question, toggles several and undoes", async () => {
  const r = root(
    "<input type=hidden><div role=list>" +
      ["A", "B", "C", "D", "E"].map(wrapped).join("") +
      "</div>",
  );
  const d = read(r);
  assert.equal(d.q.type, "checkbox");
  assert.equal(locate({ getSelection: () => null }, d.nodes[1]), r);
  assert.equal(locate(null, null, { target: d.nodes[1] }), null);
  d.nodes[1].click();
  const tx = await apply(d, snapshot(d), {
    type: "checkbox",
    status: "ok",
    answer: ["o4", "o0"],
  });
  assert.deepEqual(snapshot(d), ["o0", "o4"]);
  await tx.undo();
  assert.deepEqual(snapshot(d), ["o1"]);
});
test("reject nested questions and mixed checkbox groups", () => {
  for (const extra of [
    "<div role=heading>X</div>",
    "<input type=text>",
    choices("checkbox"),
  ]) {
    const r = root(
      "<div role=list>" +
        wrapped("A").replace("</label>", extra + "</label>") +
        "</div>",
    );
    assert.throws(() => read(r), /AMBIGUOUS/);
  }
  assert.throws(
    () =>
      read(
        root(
          "<div role=list>" +
            wrapped("A") +
            "</div><div role=list>" +
            wrapped("B") +
            "</div>",
        ),
      ),
    /AMBIGUOUS/,
  );
});
test("Forms short field with score note signals edits and restores its value", async () => {
  const r = root(
    '<span role=note>0 分</span><input type=text aria-labelledby="q note"><div>您的回答</div><div role=alert></div>',
  );
  const d = read(r),
    n = d.nodes[0],
    events = [];
  n.value = "old";
  for (const e of ["input", "change", "focusout"])
    n.addEventListener(e, () => events.push([e, n.value]));
  const tx = await apply(d, snapshot(d), {
    type: "short",
    status: "ok",
    answer: ["測試"],
  });
  assert.deepEqual(events, [
    ["input", "測試"],
    ["change", "測試"],
    ["focusout", "測試"],
  ]);
  await tx.undo();
  assert.equal(n.value, "old");
});

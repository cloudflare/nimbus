import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { JSDOM } from "jsdom";

let editorModule: typeof import("../src/_internal/review/editor/index.ts");
let dom: JSDOM;
let pageFetches = 0;

before(async () => {
  dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  const { window } = dom;
  for (const key of ["window", "document", "Node", "HTMLElement", "Element", "Text", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "DOMParser", "KeyboardEvent", "Event", "navigator", "location"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : (window as unknown as Record<string, unknown>)[key], configurable: true, writable: true });
  Object.defineProperty(globalThis, "fetch", {
    value: async () => {
      pageFetches++;
      return new Response("");
    },
    configurable: true,
    writable: true,
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.document.elementFromPoint = () => null;
  Object.assign(window.Range.prototype, { getClientRects: () => [], getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) });
  editorModule = await import("../src/_internal/review/editor/index.ts");
});

after(() => dom.window.close());

type Call = { action: string; body: Record<string, unknown> };

const start = async (html: string, reply: (call: Call) => Record<string, unknown>, ...before: Element[]) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.replaceChildren(...before, root);
  pageFetches = 0;
  const calls: Call[] = [];
  const toasts: string[] = [];
  const editor = await editorModule.startEditor({
    root,
    toast: (message) => void toasts.push(message),
    post: async (action, body = {}) => {
      const call = { action, body };
      calls.push(call);
      return { status: "saved", ...reply(call) } as Record<string, unknown> & { status: string };
    },
  });
  return { root, editor, calls, toasts };
};

const nudge = async (root: Element, text: string, key: "ArrowUp" | "ArrowDown") => {
  const block = [...root.querySelectorAll("h2, p")].find((element) => element.textContent === text)!;
  (root as HTMLElement).focus();
  const range = document.createRange();
  range.setStart(block.firstChild!, 1);
  range.collapse(true);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  block.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 50));
};

const order = (root: Element) => [...root.children].map((child) => (child.matches("h2, p") ? child.textContent : child.tagName.toLowerCase()));

const moves = (calls: Call[]) => calls.filter((call) => call.action === "component").map(({ body }) => ({ block: body.block, beside: body.beside, side: body.side }));

const partial =
  '<details><summary><p>More</p></summary><p data-nbr="3.cc.0-20">Read <a href="https://example.com" data-nbr="3.cc.5-19">this<span data-nbr-decoration="">↗</span></a>.</p><p data-nbr="2.bb.10-20">Also this.</p></details>';

describe("review editor: moving a block past another file's content", () => {
  it("jumps a partial's output and lands next to the nearest block from the same file, without reloading", async () => {
    const { root, calls, toasts } = await start(`<h2 data-nbr="1.aa.0-8" id="p">Prereqs</h2><p data-nbr="2.bb.0-8">Partial.</p>${partial}<h2 data-nbr="1.aa.20-28" id="c">Create</h2>`, ({ action }) =>
      action === "component" ? { rev: "ab", map: [[0, 8, 0], [10, 18, 20], [20, 28, 10]] } : {},
    );
    await nudge(root, "Create", "ArrowUp");
    assert.deepEqual(moves(calls), [{ block: { start: 20, end: 28 }, beside: { start: 0, end: 8 }, side: "after" }]);
    assert.deepEqual(order(root), ["Prereqs", "Create", "Partial.", "details"]);
    assert.deepEqual(toasts, []);
    assert.equal(pageFetches, 0);
  });

  it("jumps it moving down too", async () => {
    const { root, calls } = await start(`<h2 data-nbr="1.aa.0-8" id="p">Prereqs</h2><p data-nbr="2.bb.0-8">Partial.</p>${partial}<h2 data-nbr="1.aa.20-28" id="c">Create</h2>`, ({ action }) =>
      action === "component" ? { rev: "ab", map: [[0, 8, 10], [10, 18, 0], [20, 28, 20]] } : {},
    );
    await nudge(root, "Prereqs", "ArrowDown");
    assert.deepEqual(moves(calls), [{ block: { start: 0, end: 8 }, beside: { start: 20, end: 28 }, side: "before" }]);
    assert.deepEqual(order(root), ["Partial.", "details", "Prereqs", "Create"]);
    assert.equal(pageFetches, 0);
  });

  it("doesn't jump two separate partials in one step", async () => {
    const { root, calls, toasts } = await start(
      `<h2 data-nbr="1.aa.0-8" id="a">First</h2><p data-nbr="2.bb.0-8">One.</p><p data-nbr="3.cc.0-8">Two.</p><h2 data-nbr="1.aa.40-48" id="b">Second</h2>`,
      () => ({}),
    );
    await nudge(root, "Second", "ArrowUp");
    assert.deepEqual(moves(calls), []);
    assert.deepEqual(toasts, ["That block can't be moved there."]);
  });

  it("doesn't land beside a component placed only by its neighbours", async () => {
    const { root, calls, toasts } = await start(
      `<h2 data-nbr="1.aa.0-8" id="a">First</h2><div class="widget"><svg></svg></div><p data-nbr="2.bb.0-8">One.</p><h2 data-nbr="1.aa.40-48" id="b">Second</h2>`,
      () => ({}),
    );
    await nudge(root, "Second", "ArrowUp");
    assert.deepEqual(moves(calls), []);
    assert.deepEqual(toasts, ["That block can't be moved there."]);
  });

  it("doesn't jump a component whose output carries no source", async () => {
    const { root, calls } = await start(
      `<h2 data-nbr="1.aa.0-8" id="p">Prereqs</h2><p data-nbr="2.bb.0-8">Partial.</p><div class="widget"><svg></svg></div><h2 data-nbr="1.aa.20-28" id="c">Create</h2>`,
      () => ({}),
    );
    await nudge(root, "Create", "ArrowUp");
    assert.ok(!moves(calls).some((move) => JSON.stringify(move.beside) === JSON.stringify({ start: 0, end: 8 })));
  });
});

describe("review editor: typing while the page renders again after a move", () => {
  it("saves only what was typed, from where the move left it", async () => {
    let applied: Record<string, unknown> | undefined;
    const { root, editor } = await start(
      `<p data-nbr="1.aa.0-3">aaa</p><p data-nbr="1.aa.5-8">bbb</p><div class="widget"><svg></svg></div>`,
      ({ action, body }) => {
        if (action === "apply") applied = body;
        return action === "component" ? { rev: "bb", map: [[0, 3, 5], [5, 8, 0]] } : { status: "stale" };
      },
    );
    await nudge(root, "bbb", "ArrowUp");
    assert.deepEqual(order(root), ["bbb", "aaa", "div"]);
    assert.ok(pageFetches > 0);
    (root.querySelector("p")!.firstChild as Text).data = "bbb!";
    await new Promise((resolve) => setTimeout(resolve, 50));
    await editor.flush();
    assert.equal(applied?.rev, "bb");
    assert.deepEqual((applied?.ops as { replace: unknown }[]).map((op) => op.replace), [[[0, 3]]]);
  });
});

describe("review editor: moving a block after the file changed elsewhere", () => {
  it("shows the latest page instead of moving by out-of-date positions once a title save finds the change", async () => {
    const heading = document.createElement("h1");
    heading.textContent = "Old";
    const title = { file: 1, kind: "frontmatter", component: null, name: "title", value: "Old", raw: "Old", start: 0, end: 3 };
    const { root, calls, toasts } = await start(
      `<p data-nbr="1.aa.10-13">aaa</p><p data-nbr="1.aa.15-18">bbb</p>`,
      ({ action }) => (action === "props" ? { entries: [title] } : action === "prop" ? { prior: "zz", rev: "bb", raw: "New", start: 0, end: 3, from: 0, to: 3, delta: 0 } : {}),
      heading,
    );
    heading.textContent = "New";
    heading.dispatchEvent(new Event("input"));
    await nudge(root, "bbb", "ArrowUp");
    assert.equal(calls.filter((call) => call.action === "prop").length, 1);
    assert.deepEqual(moves(calls), []);
    assert.deepEqual(toasts, ["This page changed on disk. Showing the latest."]);
    assert.ok(pageFetches > 0);
  });
});

describe("review editor: heading text", () => {
  const headingsIn = (html: string) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return [...holder.querySelectorAll("h2")];
  };

  it("reads a rendered heading the way it reads its own, past components, decorations and anchors", async () => {
    const page = `<h2 data-nbr="1.aa.0-14" id="f">Forward <span class="badge">Beta<span data-nbr-decoration="">↗</span></span><a class="heading-anchor" data-nbr-decoration="" href="#f">#</a></h2><h2 data-nbr="1.aa.20-30" id="d"><a href="https://example.com" data-nbr="1.aa.23-29">Docs<span data-nbr-decoration="">↗</span></a><sup>1</sup></h2><h2 data-nbr="1.aa.40-48" id="p"><strong>Plain</strong> <code>text</code></h2><h2 data-nbr="1.aa.50-58" id="b">Line<br> break</h2><h2 data-nbr="1.aa.60-68" id="n">Kept<br>&nbsp;space</h2><h2 data-nbr="1.aa.70-84" id="c">In <code>x<br> y</code></h2>`;
    const { editor } = await start(page, () => ({}));
    assert.deepEqual(editor.headings(), ["Forward Beta", "Docs1", "Plain text", "Linebreak", "Kept space", "In x y"]);
    assert.deepEqual(editor.headingTexts(headingsIn(page)), editor.headings());
    assert.deepEqual(editor.headingTexts(headingsIn(page.replaceAll('<span data-nbr-decoration="">↗</span>', ""))), editor.headings());
    assert.notDeepEqual(editor.headingTexts(headingsIn(page.replace("Beta", "Gamma"))), editor.headings());
  });
});

describe("review editor: neighbouring lists", () => {
  it("saves only the edited block when the source keeps two lists apart", async () => {
    const list = (from: number, text: string) => `<ul data-nbr="1.aa.${from}-${from + 5}"><li data-nbr="1.aa.${from}-${from + 5}">${text}</li></ul>`;
    const { root, editor, calls } = await start(`<p data-nbr="1.aa.0-5">Intro</p>${list(10, "One")}${list(20, "Two")}`, ({ action }) => (action === "apply" ? { status: "refused" } : {}));
    (root as HTMLElement).focus();
    root.querySelector("p")!.firstChild!.nodeValue = "Intros";
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(root.querySelectorAll("ul").length, 2);
    await editor.flush();
    const ops = calls.filter((call) => call.action === "apply").flatMap(({ body }) => body.ops as { replace: number[][] }[]);
    assert.deepEqual(ops.map((op) => op.replace), [[[0, 5]]]);
  });
});

describe("review editor: saves", () => {
  it("saves one part of a page at a time", async () => {
    const waiting: ((value: Record<string, unknown>) => void)[] = [];
    const html = (from: number, text: string) => `<p data-nbr="1.aa.${from}-${from + 5}">${text}</p>`;
    const roots = [html(0, "First"), html(20, "Other")].map((part) => {
      const root = document.createElement("div");
      root.innerHTML = part;
      return root;
    });
    document.body.replaceChildren(...roots);
    const sent: { replace: number[][] }[][] = [];
    const post = async (action: string, body: Record<string, unknown> = {}) => {
      if (action !== "apply") return { status: "saved" };
      sent.push(body.ops as { replace: number[][] }[]);
      return new Promise<Record<string, unknown> & { status: string }>((resolve) => waiting.push(resolve as never));
    };
    const bus: import("../src/_internal/review/editor/index.ts").Bus = { members: new Set(), reloadAll: async () => {}, inserts: [], redos: [], texts: new Map(), record: () => {}, edits: 0, available: new Map(), saving: null };
    const main = await editorModule.startEditor({ root: roots[0]!, toast: () => {}, post, bus });
    const other = await editorModule.startEditor({ root: roots[1]!, toast: () => {}, post, region: true, bus });
    roots[0]!.querySelector("p")!.firstChild!.nodeValue = "First!!!";
    roots[1]!.querySelector("p")!.firstChild!.nodeValue = "Other!";
    await new Promise((resolve) => setTimeout(resolve, 50));
    const saves = [main.flush(), other.flush()];
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(sent.map((ops) => ops.map((op) => op.replace)), [[[[0, 5]]]]);
    waiting[0]!({ status: "saved", rev: "bb", outside: [], ops: [{ op: 0, start: 0, end: 5, delta: 3, ranges: [[0, 8]] }] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(sent[1]!.map((op) => op.replace), [[[23, 28]]]);
    waiting[1]!({ status: "saved", rev: "cc", outside: [], ops: [{ op: 0, start: 23, end: 28, delta: 1, ranges: [[23, 29]] }] });
    await Promise.all(saves);
  });
});

describe("review editor: content that isn't in the file as shown", () => {
  const edit = async (html: string) => {
    const { root, editor, calls } = await start(html, ({ action }) => (action === "apply" ? { status: "refused" } : {}));
    root.querySelector("p[data-nbr], p")!.firstChild!.nodeValue = "Intros";
    await new Promise((resolve) => setTimeout(resolve, 50));
    await editor.flush();
    return calls.filter((call) => call.action === "apply").flatMap(({ body }) => (body.ops as { replace: number[][]; after: unknown[] }[]).map((op) => [op.replace, op.after.length]));
  };

  it("never saves a standalone image the page already had as a new one", async () => {
    assert.deepEqual(await edit('<p data-nbr="1.aa.0-5">Intro</p><img data-nbr="1.aa.7-30" src="/_image?href=x" alt="Shot"><p data-nbr="1.aa.32-36">Last</p>'), [[[[0, 5]], 1]]);
  });

  it("never saves unmarked content the page already had", async () => {
    assert.deepEqual(await edit('<p data-nbr="1.aa.0-5">Intro</p><img src="/_image?href=x" alt="Shot"><p data-nbr="1.aa.32-36">Last</p>'), [[[[0, 5]], 1]]);
  });
});

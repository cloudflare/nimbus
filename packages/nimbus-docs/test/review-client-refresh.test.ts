import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";

const headingsOf = (order: string[]) => order.map((id, index) => `<h2 data-nbr="0.${index + 1}" id="${id}">${id.toUpperCase()}</h2>`).join("");
const tocOf = (order: string[]) => `<div class="toc">${order.map((id) => `<a href="#${id}">${id.toUpperCase()}</a>`).join("")}</div>`;
const page = (order: string[], tocFirst = false) => {
  const content = `<div class="main"><div class="content">${headingsOf(order)}</div></div>`;
  return `<!doctype html><html><head></head><body><div class="layout">${tocFirst ? tocOf(order) + content : content + tocOf(order)}</div></body></html>`;
};

let dom: JSDOM | undefined;
let render = "";
let headings: string[] = [];
let renders = 0;
let reloads = 0;
let saved: (() => void) | undefined;
let notify: ((data: { files: number[]; revs?: Record<number, string> }) => void) | undefined;
let files = [0];
let revisions: Record<number, string> = {};
let synced = 0;
let onRender: (() => void) | undefined;
let boots = 0;

afterEach(() => dom?.window.close());

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const toc = () => [...document.querySelectorAll(".toc a")].map((link) => link.textContent).join(",");

const boot = async (html: string, rootSelector: string, failFirstRender = false) => {
  let failing = failFirstRender;
  render = html;
  headings = ["A", "B"];
  renders = 0;
  reloads = 0;
  saved = undefined;
  files = [0];
  revisions = {};
  synced = 0;
  onRender = undefined;
  const generation = ++boots;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => {
    if (/navigation/i.test(error.message)) reloads++;
  });
  dom = new JSDOM(html, { url: "http://localhost/guide/", pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  for (const key of ["window", "document", "Node", "HTMLElement", "Element", "Event", "DOMParser", "navigator", "location", "sessionStorage", "requestAnimationFrame", "getComputedStyle"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : (window as unknown as Record<string, unknown>)[key], configurable: true, writable: true });
  Object.defineProperty(globalThis, "ResizeObserver", { value: class { observe() {} disconnect() {} }, configurable: true, writable: true });
  Object.defineProperty(globalThis, "fetch", {
    value: async (url: string) => {
      if (url.includes("/_nimbus/review/")) return new Response(JSON.stringify({ status: "ok" }));
      renders++;
      onRender?.();
      if (failing) {
        failing = false;
        throw new TypeError("offline");
      }
      return new Response(render);
    },
    configurable: true,
    writable: true,
  });
  const { reviewClient } = await import("../src/_internal/review/client.ts");
  const root = document.querySelector(rootSelector)!;
  reviewClient("token", { on: (_event, listener) => void (notify = listener) }, "nimbus:content", async () => ({
    startEditor: async (options) => {
      saved = options.onSaved;
      return {
        destroy() {},
        flush: async () => {},
        reload: async () => true,
        latest: async () => new DOMParser().parseFromString(render, "text/html"),
        edits: () => 0,
        pending: () => false,
        busy: () => generation !== boots,
        files: () => files,
        revision: (file) => revisions[file],
        headings: () => headings,
        headingTexts: (elements) => elements.map((element) => element.textContent ?? ""),
        syncHeadingIds() {
          synced++;
        },
        root: () => root,
        attachProps: async () => {},
      };
    },
  }), null);
  const pill = document.querySelector(".nbr-pill") as HTMLElement;
  pill.click();
  for (let wait = 0; wait < 40 && !saved; wait++) await settle(25);
  assert.ok(saved, "review mode started");
  return pill;
};

const move = async (order: string[], tocFirst = false) => {
  render = page(order, tocFirst);
  headings = order.map((id) => id.toUpperCase());
  const before = renders;
  saved!();
  for (let wait = 0; wait < 60 && renders === before; wait++) await settle(25);
  await settle(50);
};

const leave = async (pill: HTMLElement) => {
  const before = reloads;
  pill.click();
  for (let wait = 0; wait < 40 && reloads === before && pill.getAttribute("aria-pressed") === "true"; wait++) await settle(25);
};

const widgetBeforeToc = () => {
  const widget = document.createElement("div");
  widget.textContent = "Widget";
  document.querySelector(".toc")!.before(widget);
  return widget;
};

it("refreshes what's around the editor only where the page's own elements line up", async () => {
  const pill = await boot(page(["a", "b"]), ".main");

  document.body.append(document.createElement("div"));
  await move(["b", "a"]);
  assert.equal(toc(), "B,A", "a script's element at the end of the body");

  document.querySelector(".toc")!.classList.add("active");
  document.querySelector(".toc")!.id = "toc";
  document.querySelector(".toc")!.append(Object.assign(document.createElement("button"), { textContent: "Was this helpful?" }));
  await move(["a", "b"]);
  assert.equal(toc(), "A,B", "a script's class, id and text in the table of contents");

  const widget = widgetBeforeToc();
  await move(["b", "a"]);
  assert.equal(widget.textContent, "Widget", "an element like the page's own is left alone");
  assert.equal(toc(), "A,B");

  widget.remove();
  await move(["b", "a"]);
  assert.equal(toc(), "B,A", "a refused refresh is caught up by the next");

  await move(["a", "b"], true);
  assert.equal(document.querySelectorAll(".content").length, 1, "a render that moved the content isn't paired by position");
  assert.equal(toc(), "B,A");

  render = page(["a", "b"]);
  const stray = widgetBeforeToc();
  await leave(pill);
  assert.equal(reloads, 1, "leaving reloads when the page can't be refreshed in place");

  stray.remove();
  await leave(pill);
  assert.equal(pill.getAttribute("aria-pressed"), "false");
  assert.equal(toc(), "A,B", "leaving refreshes the table of contents");
  assert.equal(reloads, 1);
});

it("leaves an element a script put where the page's own was", async () => {
  const pill = await boot(page(["a", "b"]), ".main");
  const layout = document.querySelector(".layout")!;
  layout.prepend(document.querySelector(".toc")!);
  const widget = document.createElement("div");
  widget.textContent = "Widget";
  layout.append(widget);
  await move(["b", "a"]);
  assert.equal(widget.textContent, "Widget");
  assert.equal(document.querySelectorAll(".toc").length, 1);
  await leave(pill);
  assert.equal(reloads, 1);
});

it("leaves a script's element where a region with no links was", async () => {
  const shell = (toc: string, extra = "") =>
    `<!doctype html><html><head></head><body><div class="layout"><div class="main"><div class="content"><p data-nbr="0.1">P</p>${extra}</div></div>${toc}</div></body></html>`;
  const icon = `<svg><use href="#menu"></use></svg>`;
  const pill = await boot(shell(`<div class="toc">${icon}<button value="1">Contents</button></div>`), ".main");
  const layout = document.querySelector(".layout")!;
  layout.prepend(document.querySelector(".toc")!);
  const widget = document.createElement("div");
  widget.innerHTML = `${icon}<input value="1"><canvas></canvas>`;
  layout.append(widget);
  render = shell(`<div class="toc">${icon}<button value="1">Contents</button>${tocOf(["a"])}</div>`, headingsOf(["a"]).replace("0.1", "0.2"));
  headings = ["A"];
  const before = renders;
  saved!();
  for (let wait = 0; wait < 60 && renders === before; wait++) await settle(25);
  await settle(50);
  assert.ok(widget.isConnected && widget.querySelector("canvas"));
  assert.equal(document.querySelectorAll(".toc").length, 1);
  await leave(pill);
  assert.equal(reloads, 1);
});

it("reloads on leaving when there was no render to compare with", async () => {
  const pill = await boot(page(["a", "b"]), ".main", true);
  await move(["b", "a"]);
  await leave(pill);
  assert.equal(reloads, 1);
});

it("reloads on leaving when the content moved into a new element of its own", async () => {
  const pill = await boot(`<!doctype html><html><head></head><body><div><div>${headingsOf(["a", "b"])}</div></div><footer></footer></body></html>`, "body > div");
  render = `<!doctype html><html><head></head><body><div><div>${headingsOf(["a", "b"])}</div>${tocOf(["a", "b"])}</div><footer></footer></body></html>`;
  await leave(pill);
  assert.equal(reloads, 1);
});

const stampedPage = (toc: string[], rev: string, order = ["a", "b"]) =>
  page(order).replace(/data-nbr="0\.\d+"/g, `data-nbr="0.${rev}.0-1"`).replace(tocOf(order), tocOf(toc));

const saveAndWait = async (count: number) => {
  const before = renders;
  saved!();
  for (let wait = 0; wait < 80 && renders < before + count; wait++) await settle(25);
  await settle(50);
};

it("waits for the render of the saved revision, even when an older one's headings read the same", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r2" };
  render = stampedPage(["a", "b", "old"], "r1");
  await saveAndWait(2);
  assert.equal(toc(), "A,B", "an older render is not taken");
  render = stampedPage(["a", "b", "new"], "r2");
  const before = renders;
  for (let wait = 0; wait < 40 && renders === before; wait++) await settle(25);
  await settle(100);
  assert.equal(toc(), "A,B,NEW");
  assert.equal(synced, 1);
});

it("waits while a caught-up render's headings don't line up, then takes the one that does", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r2" };
  headings = ["A", "B", "C"];
  render = stampedPage(["a", "b", "old"], "r2");
  await saveAndWait(2);
  assert.equal(toc(), "A,B", "headings that don't line up are not taken");
  assert.equal(synced, 0);
  render = stampedPage(["a", "b", "new"], "r2").replace("</h2></div>", '</h2><h2 data-nbr="0.r2.4-5" id="c">C</h2></div>');
  const before = renders;
  for (let wait = 0; wait < 40 && renders === before; wait++) await settle(25);
  await settle(100);
  assert.equal(toc(), "A,B,NEW");
  assert.equal(synced, 1);
});

it("reads a code block's revision too", async () => {
  const code = (rev: string) => `<figure class="nb-code-figure"><pre data-nbr-code="1.${rev}.0-9"><code>x</code></pre></figure>`;
  await boot(stampedPage(["a", "b"], "r1").replace("</h2></div>", `</h2>${code("c1")}</div>`), ".main");
  files = [0, 1];
  revisions = { 0: "r1", 1: "c2" };
  render = stampedPage(["a", "b", "old"], "r1").replace("</h2></div>", `</h2>${code("c1")}</div>`);
  await saveAndWait(2);
  assert.equal(toc(), "A,B", "an older render of the code block's file is not taken");
  render = stampedPage(["a", "b", "new"], "r1").replace("</h2></div>", `</h2>${code("c2")}</div>`);
  const before = renders;
  for (let wait = 0; wait < 40 && renders === before; wait++) await settle(25);
  await settle(100);
  assert.equal(toc(), "A,B,NEW");
});

it("doesn't take a render that leaves out a file unless its headings line up", async () => {
  const partial = `<h2 data-nbr="1.p2.0-1" id="c">C</h2>`;
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  files = [0, 1];
  revisions = { 0: "r1", 1: "p2" };
  headings = ["A", "B", "C"];
  render = stampedPage(["a", "b", "old"], "r1");
  await saveAndWait(2);
  assert.equal(toc(), "A,B", "a render without the file is not taken");
  render = stampedPage(["a", "b", "new"], "r1").replace("</h2></div>", `</h2>${partial}</div>`);
  const before = renders;
  for (let wait = 0; wait < 40 && renders === before; wait++) await settle(25);
  await settle(100);
  assert.equal(toc(), "A,B,NEW");
});

it("doesn't pair an empty heading with no heading at all", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r2" };
  headings = [];
  render = stampedPage(["new"], "r2").replace(/<h2 [^>]*>A<\/h2><h2 [^>]*>B<\/h2>/, '<h2 data-nbr="0.r2.0-1" id="x"></h2>');
  await saveAndWait(1);
  await settle(300);
  assert.equal(toc(), "A,B");
  assert.equal(synced, 0);
});

it("judges each render against the editor's headings as they are when it arrives", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r2" };
  render = stampedPage(["a", "b", "old"], "r2");
  onRender = () => {
    headings = ["B", "A"];
    onRender = undefined;
  };
  await saveAndWait(2);
  assert.equal(toc(), "A,B", "a render of the earlier order is not taken once the editor has moved on");
  assert.equal(synced, 0);
  render = stampedPage(["b", "a", "new"], "r2", ["b", "a"]);
  const before = renders;
  for (let wait = 0; wait < 40 && renders === before; wait++) await settle(25);
  await settle(100);
  assert.equal(toc(), "B,A,NEW");
  assert.equal(synced, 1);
});

it("refreshes what's around the editor when the content store catches up with an outside edit, not with its own", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r1" };
  render = stampedPage(["a", "b", "new"], "r1");
  notify!({ files: [0], revs: { 0: "r1" } });
  notify!({ files: [] });
  await settle(700);
  assert.equal(renders, 1, "its own save renders nothing");

  notify!({ files: [0], revs: { 0: "r2" } });
  await settle(100);
  assert.equal(toc(), "A,B");
  notify!({ files: [] });
  await settle(700);
  assert.equal(toc(), "A,B,NEW");
});

it("refreshes what's around the editor once an edit to another page reaches the content store", async () => {
  await boot(stampedPage(["a", "b"], "r1"), ".main");
  revisions = { 0: "r1" };
  render = stampedPage(["a", "b", "new"], "r1");
  notify!({ files: [1], revs: { 1: "r1" } });
  await settle(700);
  assert.equal(renders, 1, "nothing to show before the store has it");
  notify!({ files: [] });
  await settle(700);
  assert.equal(toc(), "A,B,NEW");
});

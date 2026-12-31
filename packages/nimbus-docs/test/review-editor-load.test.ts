import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { DOMSerializer } from "prosemirror-model";

let load: typeof import("../src/_internal/review/editor/load.ts");
let schemaModule: typeof import("../src/_internal/review/editor/schema.ts");

before(async () => {
  const { window } = new JSDOM("<!doctype html><body></body>");
  Object.assign(globalThis, { window, document: window.document, Node: window.Node, HTMLElement: window.HTMLElement, Element: window.Element });
  load = await import("../src/_internal/review/editor/load.ts");
  schemaModule = await import("../src/_internal/review/editor/schema.ts");
});

const root = (html: string) => {
  const element = document.createElement("div");
  element.innerHTML = html;
  return element;
};

const top = (html: string) => {
  const loaded = load.loadDocument(root(html), []);
  const nodes: { type: string; shell: string | null; text: string; inert: boolean }[] = [];
  loaded.doc.forEach((node) => nodes.push({ type: node.type.name, shell: (node.attrs.shell as string | null) ?? null, text: node.textContent, inert: node.type.name === "island" && loaded.inert.has(node.attrs.html as string) }));
  return { nodes, loaded };
};

describe("review editor: blocks a site's plugins wrap", () => {
  it("edits a heading inside a wrapper and keeps the wrapper around it", () => {
    const { nodes } = top(
      '<div class="heading-wrapper" data-nbr-wrapper=""><h2 data-nbr="1.a.10-17" id="t">Title</h2><a class="anchor" href="#t" data-nbr-decoration="">#</a></div><p data-nbr="1.a.19-24">Body.</p>',
    );
    assert.deepEqual(
      nodes.map(({ type, text }) => [type, text]),
      [
        ["heading", "Title"],
        ["paragraph", "Body."],
      ],
    );
    const shell = nodes[0]!.shell!;
    assert.match(shell, /^<div class="heading-wrapper" data-nbr-wrapper=""><template data-nbr-slot=""><\/template><a class="anchor" href="#t" data-nbr-decoration="">#<\/a><\/div>$/);
    const heading = schemaModule.schema.nodes.heading!.create({ level: 2, shell }, schemaModule.schema.text("Edited"));
    const { dom, contentDOM } = DOMSerializer.renderSpec(document, heading.type.spec.toDOM!(heading));
    const element = dom as HTMLElement;
    assert.equal(element.className, "heading-wrapper");
    assert.equal(contentDOM?.tagName, "H2");
    assert.equal(element.querySelector("a")!.getAttribute("contenteditable"), "false");
    assert.equal(element.querySelector("template"), null);
  });

  it("finds the block through nested wrappers", () => {
    const { nodes } = top('<div data-nbr-wrapper=""><div data-nbr-wrapper=""><p data-nbr="1.a.0-5">Text.</p></div></div>');
    assert.equal(nodes[0]!.type, "paragraph");
    assert.match(nodes[0]!.shell!, /^<div data-nbr-wrapper=""><div data-nbr-wrapper=""><template data-nbr-slot=""><\/template><\/div><\/div>$/);
  });

  it("locks a wrapper that holds more than one block, or text of its own, and keeps review from addressing it", () => {
    const { nodes, loaded } = top(
      '<div data-nbr-wrapper=""><p data-nbr="1.a.0-2">A.</p><p data-nbr="1.a.4-6">B.</p></div><div data-nbr-wrapper="">Note <p data-nbr="1.a.8-10">C.</p></div><p data-nbr="1.a.12-14">D.</p>',
    );
    assert.deepEqual(
      nodes.map(({ type, inert }) => [type, inert]),
      [
        ["island", true],
        ["island", true],
        ["paragraph", false],
      ],
    );
    assert.equal(loaded.regions.size, 0);
  });

  it("locks a plugin's decoration, such as a diagram, without editing what's inside it", () => {
    const { nodes, loaded } = top(
      '<div class="mermaid-container" data-nbr-decoration=""><pre class="mermaid" data-nbr-decoration="">graph</pre><p data-nbr="1.a.0-5">Caption.</p></div><hr data-nbr-decoration=""><p data-nbr="1.a.7-12">After.</p>',
    );
    assert.deepEqual(
      nodes.map(({ type, inert }) => [type, inert]),
      [
        ["island", true],
        ["island", true],
        ["paragraph", false],
      ],
    );
    assert.equal(loaded.regions.size, 0);
  });

  it("treats a decoration as locked even when it carries a stamp or looks like a rule or code", () => {
    const { nodes } = top('<hr data-nbr="1.a.0-3" data-nbr-decoration=""><figure class="nb-code-figure" data-nbr-code="1.a.5-9" data-nbr-decoration=""><pre>x</pre></figure>');
    assert.deepEqual(
      nodes.map(({ type, inert }) => [type, inert]),
      [
        ["island", true],
        ["island", true],
      ],
    );
  });

  it("keeps blocks inside a malformed wrapper or a decoration locked when a component holds them", () => {
    const { nodes, loaded } = top(
      '<aside><div data-nbr-wrapper="">Note <p data-nbr="1.a.0-2">A.</p></div></aside><aside><div data-nbr-decoration=""><p data-nbr="1.a.4-6">B.</p></div><p data-nbr="1.a.8-10">C.</p></aside>',
    );
    assert.deepEqual(
      nodes.map(({ type }) => type),
      ["island", "island"],
    );
    assert.equal(loaded.regions.size, 0);
  });

  it("leaves a component's islands addressable", () => {
    const { nodes } = top('<aside class="callout"><p data-nbr="1.a.0-5">Note.</p></aside>');
    assert.ok(nodes.every((node) => !node.inert));
  });
});

describe("review editor: items of a list or table it can't map", () => {
  it("locks the list when only its items carry stamps", () => {
    for (const html of [
      '<div class="steps"><ol><li>Open <a class="button" href="/">Dashboard</a></li><li data-nbr="1.a.20-31">Select it.</li><li data-nbr="1.a.32-40">Deploy.</li></ol></div>',
      '<ol><li>Open <span class="button">Dashboard</span></li><li data-nbr="1.a.20-31">Select it.</li></ol>',
      '<section><table><tbody><tr data-nbr="1.a.0-9"><td data-nbr="1.a.1-4">A</td></tr><tr><td>B</td></tr></tbody></table></section>',
    ]) {
      const { nodes, loaded } = top(html);
      assert.deepEqual(
        nodes.map(({ type }) => type),
        ["island"],
        html,
      );
      assert.equal(loaded.regions.size, 0, html);
      assert.equal(loaded.containers.size, 0, html);
    }
  });

  it("still edits the blocks around such a list inside a component", () => {
    const { loaded } = top('<div class="tabs"><div class="tab"><p data-nbr="1.a.0-5">Intro.</p><ol><li>Open <span class="button">Go</span></li><li data-nbr="1.a.20-31">Select it.</li></ol></div></div>');
    assert.equal(loaded.regions.size, 1);
    assert.deepEqual(
      [...loaded.regions.values()][0]!.map((holder) => holder.className),
      ["tab"],
    );
  });
});

describe("review editor: selection never rests on a block it can't edit", () => {
  const away = async (html: string, index: number, forward = true) => {
    const { awayFromInert } = await import("../src/_internal/review/editor/inert.ts");
    const { NodeSelection } = await import("prosemirror-state");
    const { loaded } = top(html);
    const inert = (node: import("prosemirror-model").Node) => node.type.name === "island" && loaded.inert.has(node.attrs.html as string);
    let pos = 0;
    for (let i = 0; i < index; i++) pos += loaded.doc.child(i).nodeSize;
    const found = awayFromInert(loaded.doc, pos, pos + loaded.doc.child(index).nodeSize, forward, inert);
    return found && { type: found.constructor.name, text: found instanceof NodeSelection ? found.node.type.name : found.$from.parent.textContent };
  };
  const diagram = '<div class="mermaid-container" data-nbr-decoration=""><pre class="mermaid">graph</pre></div>';

  it("moves to the nearest text in the direction of travel, then the other way", async () => {
    const page = `<p data-nbr="1.a.0-6">Before</p>${diagram}<p data-nbr="1.a.8-13">After</p>`;
    assert.deepEqual(await away(page, 1, true), { type: "TextSelection", text: "After" });
    assert.deepEqual(await away(page, 1, false), { type: "TextSelection", text: "Before" });
    assert.deepEqual(await away(`${diagram}<p data-nbr="1.a.0-5">After</p>`, 0, false), { type: "TextSelection", text: "After" });
  });

  it("anchors a slash insert where the removed list item stood, not where the caret lands", async () => {
    const { clearSlash } = await import("../src/_internal/review/editor/slash.ts");
    const { EditorState, TextSelection } = await import("prosemirror-state");
    const { schema } = schemaModule;
    const n = schema.nodes;
    const island = () => n.island.create({ html: "<div>diagram</div>" });
    const item = (text: string) => n.list_item.create(null, n.paragraph.create(null, schema.text(text)));
    const kinds = (doc: import("prosemirror-model").Node) => {
      const names: string[] = [];
      doc.forEach((node) => names.push(node.textContent ? `${node.type.name}:${node.textContent}` : node.type.name));
      return names;
    };
    const cases = [
      { items: [item("/")], after: island(), at: island().nodeSize, left: ["island", "island"] },
      { items: [item("/")], after: n.paragraph.create(null, schema.text("After")), at: island().nodeSize, left: ["island", "paragraph:After"] },
      { items: [item("a"), item("/")], after: n.paragraph.create(null, schema.text("After")), at: island().nodeSize + 1 + item("a").nodeSize, left: ["island", "bullet_list:a", "paragraph:After"] },
    ];
    for (const { items, after, at: expected, left } of cases) {
      const doc = n.doc.create(null, [island(), n.bullet_list.create(null, items), after]);
      const slash = island().nodeSize + 1 + items.slice(0, -1).reduce((size, node) => size + node.nodeSize, 0) + 2;
      const state = EditorState.create({ doc, selection: TextSelection.create(doc, slash + 1) });
      const tr = state.tr;
      const { at, removed } = clearSlash(tr, slash, slash + 1);
      assert.equal(removed, true);
      assert.equal(at, expected);
      assert.deepEqual(kinds(tr.doc), left);
      assert.equal(tr.doc.resolve(at).node(1)?.type.name ?? "doc", items.length > 1 ? "bullet_list" : "doc");
    }
  });

  it("selects the nearest editable block when there is no text, skipping other inert ones", async () => {
    assert.deepEqual(await away(`${diagram}${diagram}<hr data-nbr="1.a.0-3">`, 0), { type: "NodeSelection", text: "horizontal_rule" });
    assert.equal(await away(`${diagram}${diagram}`, 0), null);
  });
});

describe("review editor: inline code inside other formatting", () => {
  it("keeps the link, bold and italics around inline code", async () => {
    const { toMdast } = await import("../src/_internal/review/editor/mdast.ts");
    const { loaded } = top('<p data-nbr="1.a.0-60">Use <a data-nbr="1.a.2-3" href="/cf/">CLI (<code data-nbr="1.a.4-5">cf</code>)</a>, <strong data-nbr="1.a.6-7"><code data-nbr="1.a.8-9">a</code></strong> or <em data-nbr="1.a.10-11"><code data-nbr="1.a.12-13">b</code></em>.</p>');
    assert.deepEqual(toMdast(loaded.doc.child(0)).children, [
      { type: "text", value: "Use " },
      { type: "link", url: "/cf/", title: null, children: [{ type: "text", value: "CLI (" }, { type: "inlineCode", value: "cf" }, { type: "text", value: ")" }] },
      { type: "text", value: ", " },
      { type: "strong", children: [{ type: "inlineCode", value: "a" }] },
      { type: "text", value: " or " },
      { type: "emphasis", children: [{ type: "inlineCode", value: "b" }] },
      { type: "text", value: "." },
    ]);
  });

  it("keeps the spaces of a code span that formatting splits", async () => {
    const { toMdast } = await import("../src/_internal/review/editor/mdast.ts");
    const { serializeBlocks } = await import("../src/_internal/review/block-patch.ts");
    const { schema } = schemaModule;
    const code = schema.marks.code!.create();
    const paragraph = schema.nodes.paragraph!.create(null, [schema.text("Run "), schema.text("a  ", [code]), schema.text(" b ", [schema.marks.strong!.create(), code]), schema.text("  c", [code]), schema.text(".")]);
    const { fromMarkdown } = await import("mdast-util-from-markdown");
    const parsed = fromMarkdown(serializeBlocks([toMdast(paragraph) as never], true, {})).children[0] as { children: { type: string; value?: string; children?: { value?: string }[] }[] };
    assert.deepEqual(
      parsed.children.map((node) => [node.type, node.value ?? node.children?.map((child) => child.value).join("")]),
      [
        ["text", "Run "],
        ["inlineCode", "a  "],
        ["strong", " b "],
        ["inlineCode", "  c"],
        ["text", "."],
      ],
    );
  });

  it("keeps repeated spaces inside inline code", async () => {
    const { toMdast } = await import("../src/_internal/review/editor/mdast.ts");
    const { loaded } = top('<p data-nbr="1.a.0-40">Run <code data-nbr="1.a.2-3">a  b</code>, <a data-nbr="1.a.4-5" href="/x/"><code data-nbr="1.a.6-7">c   d</code></a> and <strong data-nbr="1.a.8-9"><code data-nbr="1.a.10-11">e  f</code></strong>.</p>');
    assert.deepEqual(toMdast(loaded.doc.child(0)).children, [
      { type: "text", value: "Run " },
      { type: "inlineCode", value: "a  b" },
      { type: "text", value: ", " },
      { type: "link", url: "/x/", title: null, children: [{ type: "inlineCode", value: "c   d" }] },
      { type: "text", value: " and " },
      { type: "strong", children: [{ type: "inlineCode", value: "e  f" }] },
      { type: "text", value: "." },
    ]);
  });

  it("doesn't let Astro prefetch the page behind a link being edited", () => {
    const { loaded } = top('<p data-nbr="1.a.0-20">See <a data-nbr="1.a.2-3" href="/x/" class="button">this</a>.</p>');
    const paragraph = document.createElement("p");
    paragraph.append(DOMSerializer.fromSchema(schemaModule.schema).serializeFragment(loaded.doc.firstChild!.content, { document }));
    assert.equal(paragraph.innerHTML, 'See <a class="button" data-astro-prefetch="false" href="/x/">this</a>.');
  });
});

describe("review editor: components inside text", () => {
  it("keeps a component that renders as plain code, bold or a link apart from Markdown's own", () => {
    const { loaded } = top(
      '<p data-nbr="1.a.0-80"><code data-nbr="1.a.0-6">name</code> <code class="type">string</code> <strong>required</strong> <a href="/x/"><code>x</code></a> text</p>',
    );
    const parts: string[] = [];
    loaded.doc.firstChild!.forEach((node) => parts.push(node.isText ? `${node.marks.map((mark) => mark.type.name).join()}:${node.text}` : node.type.name));
    assert.deepEqual(parts, ["code:name", ": ", "inline_island", ": ", "inline_island", ": ", "inline_island", ": text"]);
  });
});

describe("review editor: line breaks", () => {
  it("tells a <br> written as a component from Markdown's own", () => {
    const { loaded } = top('<p data-nbr="1.a.0-60">One<br data-nbr="1.a.3-6">two<br>\nthree<br>four</p>');
    const breaks: unknown[] = [];
    loaded.doc.firstChild!.forEach((node) => node.type.name === "hard_break" && breaks.push(node.attrs.html));
    assert.equal(breaks.length, 3);
    assert.equal(breaks[0], null);
    assert.ok(breaks[1] && breaks[2] && breaks[1] !== breaks[2]);
  });
});

describe("review editor: a component's own script", () => {
  it("keeps the script on the page without counting it as content", () => {
    const { loaded } = top('<p data-nbr="1.a.0-60">All <span class="tip">checks</span><script type="module" src="/tip.js"></script> pass</p>');
    const nodes: unknown[] = [];
    loaded.doc.firstChild!.forEach((node) => nodes.push(node.isText ? node.text : Boolean(node.attrs.decoration)));
    assert.deepEqual(nodes, ["All ", false, true, " pass"]);
  });
});

describe("review editor: a block tag inside a table cell", () => {
  it("is kept as a component", () => {
    const { loaded } = top('<table data-nbr="1.a.0-60"><tbody><tr data-nbr="1.a.0-20"><th data-nbr="1.a.2-18"><div style="width:120px">Field</div></th></tr></tbody></table>');
    const kinds: string[] = [];
    loaded.doc.descendants((node) => void (node.isInline && kinds.push(node.type.name)));
    assert.deepEqual(kinds, ["inline_island"]);
  });
});

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { after, before, describe, it } from "node:test";
import { applyOps, type ApplyOp } from "../src/_internal/review/apply.ts";
import { parseLike, type MdastNode } from "../src/_internal/review/lookup.ts";
import { propsFor, writeProp } from "../src/_internal/review/props.ts";
import { configureReview, recordCompile, reviewableFile, reviewState, type ReviewFile } from "../src/_internal/review/state.ts";
import { insertComponent, insertItem, moveBlock, removeComponent } from "../src/_internal/review/structure.ts";
import { joinJournal, journal, readBody, scriptValue } from "../src/_internal/review/server.ts";
import { parseReviewShortcut } from "../src/_internal/review/shortcut.ts";
import { validateNimbusConfig } from "../src/_internal/validate.ts";

let root: string;

before(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "nimbus-review-save-")));
  mkdirSync(path.join(root, "docs"));
  configureReview(root, () => true);
  reviewState().active = true;
});

after(() => {
  reviewState().active = false;
  rmSync(root, { recursive: true, force: true });
});

function open(name: string, text: string): { file: ReviewFile; tree: MdastNode } {
  const target = path.join(root, "docs", name);
  writeFileSync(target, text);
  const file = reviewableFile(target)!;
  recordCompile(file, text, { gfm: true });
  return { file, tree: parseLike(file, text)! };
}

const range = (node: MdastNode): [number, number] => [node.position!.start.offset!, node.position!.end.offset!];
const paragraph = (value: string) => ({ type: "paragraph", children: [{ type: "text", value }] });
const replace = (file: ReviewFile, node: MdastNode, before: unknown, after: unknown[]): ApplyOp => ({
  file: file.id,
  replace: [range(node)],
  before: [before] as ApplyOp["before"],
  after: after as ApplyOp["after"],
});

describe("review saves", () => {
  it("writes only the changed characters and keeps the file's style", () => {
    const text = "Intro *keeps* its _style_.\r\n\r\nHello world.\r\n\r\n* one\r\n* two\r\n";
    const { file, tree } = open("style.md", text);
    const target = tree.children![1]!;
    const result = applyOps(file.id, [replace(file, target, paragraph("Hello world."), [paragraph("Hello there.")])]);
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, text.replace("Hello world.", "Hello there."));
  });

  it("writes into a component that has no content yet", () => {
    const text = 'Intro.\n\n<Steps>\n  <Step title="One">\n  </Step>\n  <Step title="Two"></Step>\n</Steps>\n';
    const { file } = open("fill.mdx", text);
    const fill = (at: number, after: unknown[]): ApplyOp => ({ file: file.id, replace: [[at, at]], before: [{ type: "paragraph", children: [] }] as ApplyOp["before"], after: after as ApplyOp["after"] });
    const first = applyOps(file.id, [fill(text.indexOf("</Step>"), [paragraph("First body."), paragraph("More.")])]);
    assert.equal(first.status, "saved");
    const saved = first as { text: string; ops: { ranges: [number, number][] }[] };
    assert.equal(saved.text, 'Intro.\n\n<Steps>\n  <Step title="One">\n    First body.\n\n    More.\n  </Step>\n  <Step title="Two"></Step>\n</Steps>\n');
    assert.deepEqual(saved.ops[0]!.ranges.map(([start, end]) => saved.text.slice(start, end)), ["First body.", "More."]);

    const second = open("fill-inline.mdx", text);
    const inline = applyOps(second.file.id, [{ ...fill(text.lastIndexOf("</Step>"), [paragraph("Second body.")]), file: second.file.id }]);
    assert.equal((inline as { text: string }).text, 'Intro.\n\n<Steps>\n  <Step title="One">\n  </Step>\n  <Step title="Two">\n    Second body.\n  </Step>\n</Steps>\n');

    const filled = open("fill-clear.mdx", saved.text);
    const body = (filled.tree.children![1]!.children![0]! as MdastNode).children!;
    const cleared = applyOps(filled.file.id, [{ file: filled.file.id, replace: body.map(range), before: [paragraph("First body."), paragraph("More.")] as ApplyOp["before"], after: [] }]);
    const emptied = cleared as { text: string; ops: { slot?: number }[] };
    assert.equal(emptied.text, text);
    assert.equal(emptied.ops[0]!.slot, text.indexOf("</Step>"));

    const third = open("fill-miss.mdx", "Intro.\n\nOutro.\n");
    assert.equal(applyOps(third.file.id, [{ ...fill(3, [paragraph("Nope.")]), file: third.file.id }]).status, "stale");
  });

  it("removes the last block without leaving a blank line at the end of the file", () => {
    const { file, tree } = open("last.md", "First.\n\nSecond.\n");
    const result = applyOps(file.id, [replace(file, tree.children![1]!, paragraph("Second."), [])]);
    assert.equal((result as { text: string }).text, "First.\n");
  });

  it("removes the last block of a component without leaving a blank line before its closing tag", () => {
    const text = 'Intro.\n\n<Steps>\n  <Step title="One">\n    First.\n\n    Second.\n  </Step>\n</Steps>\n';
    const { file, tree } = open("last-inside.mdx", text);
    const second = (tree.children![1]!.children![0]! as MdastNode).children![1]!;
    const result = applyOps(file.id, [replace(file, second, paragraph("Second."), [])]);
    assert.equal((result as { text: string }).text, text.replace("\n\n    Second.", ""));
  });

  it("puts back a removed paragraph that holds an inline component", () => {
    const text = "Intro.\n\nPress <kbd>K</kbd> to search.\n\nOutro.\n";
    const { file, tree } = open("inline.mdx", text);
    const held = { type: "paragraph", children: [{ type: "text", value: "Press " }, { type: "nbrIsland", key: "<kbd>K</kbd>" }, { type: "text", value: " to search." }] };
    const removed = applyOps(file.id, [replace(file, tree.children![1]!, held, [])]) as { text: string };
    assert.equal(removed.text, "Intro.\n\nOutro.\n");
    const again = open("inline.mdx", removed.text);
    const [start, end] = range(again.tree.children![0]!);
    const restored = applyOps(again.file.id, [
      { file: again.file.id, replace: [], anchor: { start, end, side: "after", node: paragraph("Intro.") as ApplyOp["before"][number] }, before: [], after: [held] as ApplyOp["after"] },
    ]);
    assert.equal(restored.status, "saved");
    assert.equal((restored as { text: string }).text, text);
  });

  it("keeps a second paragraph inside its footnote and refills an emptied footnote", () => {
    const text = "Body[^1].\n\n[^1]: First part second part.\n";
    const { file, tree } = open("note.md", text);
    const body = (tree.children![1]! as MdastNode).children![0]!;
    const split = applyOps(file.id, [replace(file, body, paragraph("First part second part."), [paragraph("First part"), paragraph("second part.")])]);
    assert.equal((split as { text: string }).text, "Body[^1].\n\n[^1]: First part\n\n    second part.\n");

    const cleared = applyOps(file.id, [replace(file, body, paragraph("First part second part."), [])]) as { text: string; ops: { slot?: number }[] };
    assert.equal(cleared.text, "Body[^1].\n\n[^1]:\n");
    const slot = cleared.ops[0]!.slot!;
    assert.equal(slot, cleared.text.indexOf(":") + 1);
    const again = open("note.md", cleared.text);
    const refilled = applyOps(again.file.id, [{ file: again.file.id, replace: [[slot, slot]], before: [{ type: "paragraph", children: [] }] as ApplyOp["before"], after: [paragraph("New text.")] as ApplyOp["after"] }]);
    assert.equal((refilled as { text: string }).text, "Body[^1].\n\n[^1]: New text.\n");
  });

  it("doesn't escape a period after a lone w", () => {
    const { file, tree } = open("dot.md", "Hello there.\n");
    const result = applyOps(file.id, [replace(file, tree.children![0]!, paragraph("Hello there."), [paragraph("Hello there now.")])]);
    assert.equal((result as { text: string }).text, "Hello there now.\n");
  });

  it("refuses node types the editor never produces", () => {
    const { file, tree } = open("esm.mdx", "Hello world.\n");
    const target = tree.children![0]!;
    for (const node of [
      { type: "mdxjsEsm", value: "import fs from 'node:fs'" },
      { type: "html", value: '<img src=x onerror="alert(1)">' },
      { type: "mdxFlowExpression", value: "process.exit(1)" },
      { type: "paragraph", children: [{ type: "mdxTextExpression", value: "1" }] },
    ]) {
      const result = applyOps(file.id, [replace(file, target, paragraph("Hello world."), [node])]);
      assert.equal(result.status, "refused", node.type);
    }
  });

  it("refuses unsafe link targets, control characters included", () => {
    const { file, tree } = open("links.md", "Hello world.\n");
    const target = tree.children![0]!;
    for (const url of ["javascript:alert(1)", "\u0001javascript:alert(1)", " data:text/html,x"]) {
      const link = { type: "paragraph", children: [{ type: "link", url, title: null, children: [{ type: "text", value: "x" }] }] };
      const result = applyOps(file.id, [replace(file, target, paragraph("Hello world."), [link])]);
      assert.notEqual((result as { text?: string }).text?.includes("javascript"), true, url);
    }
  });

  it("reports each block's new range when several edits share a parent", () => {
    const text = "P0.\n\nP1.\n\nP2.\n\nP3.\n\nP4.\n\nP5.\n\nP6.\n";
    const { file, tree } = open("move.md", text);
    const children = tree.children!;
    const result = applyOps(file.id, [
      { file: file.id, replace: [range(children[2]!)], before: [paragraph("P2.")] as ApplyOp["before"], after: [] },
      {
        file: file.id,
        replace: [],
        anchor: { start: range(children[5]!)[0], end: range(children[5]!)[1], side: "after", node: paragraph("P5.") as never },
        before: [],
        after: [paragraph("P2.")] as ApplyOp["after"],
      },
    ]);
    assert.equal(result.status, "saved");
    const saved = result as { text: string; ops: { ranges: [number, number][] }[] };
    assert.equal(saved.text, "P0.\n\nP1.\n\nP3.\n\nP4.\n\nP5.\n\nP2.\n\nP6.\n");
    const insert = saved.ops.find((op) => op.ranges.length === 2)!;
    assert.deepEqual(
      insert.ranges.map(([start, end]) => saved.text.slice(start, end)),
      ["P5.", "P2."],
    );
  });

  it("anchors a new block after the components that follow its anchor", () => {
    const text = '<Steps>\n  <Step title="One">\n    Body.\n\n    <PackageManagers pkg="x" />\n  </Step>\n</Steps>\n';
    const { file, tree } = open("skip.mdx", text);
    const step = (tree.children![0]!.children as MdastNode[])[0]!;
    const body = step.children![0]!;
    const [start, end] = range(body);
    const result = applyOps(file.id, [
      { file: file.id, replace: [], anchor: { start, end, side: "after", node: paragraph("Body.") as never, skip: 1 }, before: [], after: [paragraph("Tail.")] as ApplyOp["after"] },
    ]);
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, '<Steps>\n  <Step title="One">\n    Body.\n\n    <PackageManagers pkg="x" />\n\n    Tail.\n  </Step>\n</Steps>\n');
  });

  it("keeps a table's delimiter style when a column is added", () => {
    const text = "| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    const { file, tree } = open("table.md", text);
    const cell = (value: string) => ({ type: "tableCell", children: value ? [{ type: "text", value }] : [] });
    const row = (...values: string[]) => ({ type: "tableRow", children: values.map(cell) });
    const table = (...rows: ReturnType<typeof row>[]) => ({ type: "table", align: rows[0]!.children.map(() => null), children: rows });
    const result = applyOps(file.id, [
      replace(file, tree.children![0]!, table(row("A", "B"), row("1", "2")), [table(row("A", "B", "C"), row("1", "2", ""))]),
    ]);
    assert.equal(result.status, "saved");
    assert.match((result as { text: string }).text, /^\| A \| B \| C \|\n\| --- \| --- \| --- \|\n/);
    const compact = open("compact.md", "| A | B |\n|---|---|\n| 1 | 2 |\n");
    const grown = applyOps(compact.file.id, [
      replace(compact.file, compact.tree.children![0]!, table(row("A", "B"), row("1", "2")), [table(row("A", "B", "C"), row("1", "2", ""))]),
    ]);
    assert.match((grown as { text: string }).text, /\n\|---\|---\|---\|\n/);
  });

  it("saves a code example that holds table delimiter rows as typed", () => {
    const code = (value: string) => ({ type: "code", lang: "md", meta: null, value });
    for (const value of ["| :--- | ---: |", ":---: | ---", "| Left | Right |\n| :-- | --: |\n| a | b |"]) {
      const { file, tree } = open("fence.md", "Intro.\n\n```md\nold\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n");
      const result = applyOps(file.id, [replace(file, tree.children![1]!, code("old"), [code(value)])]);
      assert.equal(result.status, "saved", value);
      assert.equal((result as { text: string }).text, `Intro.\n\n\`\`\`md\n${value}\n\`\`\`\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n`);
    }
  });

  it("refuses an edit to a block that changed on disk, even when an identical block remains", () => {
    const text = "Hello.\n\nHello.\n";
    const { file, tree } = open("twins.md", text);
    writeFileSync(path.join(root, "docs", "twins.md"), "Other.\n\nHello.\n");
    const result = applyOps(file.id, [replace(file, tree.children![0]!, paragraph("Hello."), [paragraph("Edited.")])], file.rev);
    assert.equal(result.status, "stale");
  });

  it("refuses an edit when an identical block was deleted on disk", () => {
    const { file, tree } = open("twins-deleted.md", "Hello.\n\nHello.\n");
    writeFileSync(path.join(root, "docs", "twins-deleted.md"), "Hello.\n");
    const result = applyOps(file.id, [replace(file, tree.children![0]!, paragraph("Hello."), [paragraph("Edited.")])], file.rev);
    assert.equal(result.status, "stale");
  });

  it("follows a block that moved because the file changed elsewhere", () => {
    const { file, tree } = open("moved.md", "First.\n\nSecond.\n");
    writeFileSync(path.join(root, "docs", "moved.md"), "New intro.\n\nFirst.\n\nSecond.\n");
    const result = applyOps(file.id, [replace(file, tree.children![1]!, paragraph("Second."), [paragraph("Second, edited.")])], file.rev);
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, "New intro.\n\nFirst.\n\nSecond, edited.\n");
  });

  it("reports how an outside change moved the blocks an edit didn't touch", () => {
    const before = "Intro.\n\nFirst.\n\nSecond.\n\nThird.\n";
    const { file, tree } = open("shifted.md", before);
    writeFileSync(path.join(root, "docs", "shifted.md"), before.replace("Intro.", "Intro, now longer."));
    const edit = (index: number, from: string, to: string) => replace(file, tree.children![index]!, paragraph(from), [paragraph(to)]);
    const result = applyOps(file.id, [edit(2, "Second.", "Second, edited."), edit(1, "First.", "First, edited.")], file.rev);
    assert.equal(result.status, "saved");
    const { text, outside, ops } = result as Extract<typeof result, { status: "saved" }>;
    const shift = (offset: number, shifts: typeof ops) => offset + shifts.filter(({ end }) => end <= offset).reduce((sum, { delta }) => sum + delta, 0);
    const third = shift(shift(before.indexOf("Third."), outside), ops);
    assert.equal(text.slice(third), "Third.\n");
    assert.deepEqual(
      [0, 1].map((index) => text.slice(...ops.find(({ op }) => op === index)!.ranges[0]!)),
      ["Second, edited.", "First, edited."],
    );
  });

  it("refuses an edit based on a revision it has never seen", () => {
    const { file, tree } = open("unknown.md", "Hello.\n");
    writeFileSync(path.join(root, "docs", "unknown.md"), "Hello.\n\nMore.\n");
    const result = applyOps(file.id, [replace(file, tree.children![0]!, paragraph("Hello."), [paragraph("Hi.")])], "000000000000");
    assert.equal(result.status, "stale");
  });
});

describe("review props", () => {
  it("quotes titles that YAML would read as another type", () => {
    for (const value of ["2024", "true", "null", "1.5", "Yes: no", "2024-01-01", "<<", "yes"]) {
      const text = "---\ntitle: Old\n---\n\nBody.\n";
      const { file } = open("title.md", text);
      const start = text.indexOf("Old");
      const result = writeProp(file, { kind: "frontmatter", name: "title", start, end: start + 3, expected: "Old", value });
      assert.equal(result.status, "saved", value);
      assert.ok((result as { text: string }).text.includes(`title: ${JSON.stringify(value)}`), value);
    }
  });

  it("writes an attribute only on the element it was read from", () => {
    const text = '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n</Steps>\n';
    const { file } = open("steps.mdx", text);
    const start = text.indexOf("One");
    const saved = writeProp(file, { kind: "attribute", name: "title", start, end: start + 3, expected: "One", value: 'Say "hi"' });
    assert.equal(saved.status, "saved");
    assert.ok((saved as { text: string }).text.includes(`<Step title='Say "hi"'>`));
    const wrong = writeProp(file, { kind: "attribute", name: "title", start: start + 1, end: start + 3, expected: "ne", value: "x" });
    assert.notEqual(wrong.status, "saved");
  });

  it("keeps a label with both quote kinds editable, as an expression and back", () => {
    const text = '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n</Steps>\n';
    const first = open("quotes.mdx", text);
    const start = text.indexOf("One");
    const both = writeProp(first.file, { kind: "attribute", name: "title", start, end: start + 3, expected: "One", value: `Mo's "deploy"` });
    assert.equal(both.status, "saved");
    const written = (both as { text: string }).text;
    assert.ok(written.includes(`<Step title={"Mo's \\"deploy\\""}>`));
    const second = open("quotes.mdx", written);
    const [entry] = propsFor(second.file).filter((item) => item.kind === "attribute");
    assert.equal(entry?.value, `Mo's "deploy"`);
    const back = writeProp(second.file, { kind: "attribute", name: "title", start: entry!.start, end: entry!.end, expected: entry!.raw, value: "Plain" });
    assert.ok((back as { text: string }).text.includes('<Step title="Plain">'));
  });

  it("edits the text of an html element that holds only text", () => {
    const text = "<dl>\n  <dt>Aside</dt>\n  <dd>Notes and **tips**.</dd>\n  <dd>Plain notes.</dd>\n</dl>\n\n<Badge>New</Badge>\n";
    const { file } = open("terms.mdx", text);
    const entries = propsFor(file).filter((item) => item.kind === "text");
    assert.deepEqual(
      entries.map((item) => [item.component, item.value]),
      [
        ["dt", "Aside"],
        ["dd", "Plain notes."],
      ],
    );
    const [term] = entries;
    const write = (value: string) => writeProp(file, { kind: "text", name: "text", start: term!.start, end: term!.end, expected: term!.raw, value }) as { status: string; text: string };
    assert.ok(write("Callout").text.includes("<dt>Callout</dt>"));
    assert.ok(write("C# & more").text.includes("<dt>C# & more</dt>"));
    assert.ok(write("a <b> {c}").text.includes("<dt>a \\<b\\> \\{c\\}</dt>"));
    assert.ok(write("*starred*").text.includes("<dt>\\*starred\\*</dt>"));
    assert.equal(write("  ").status, "refused");
    assert.equal(writeProp(file, { kind: "text", name: "text", start: term!.start + 1, end: term!.end, expected: "side", value: "x" }).status, "stale");
  });
});

describe("review structure", () => {
  it("inserts a component after a block, separated by blank lines", () => {
    const text = "Intro.\n\nAfter.\n";
    const { file, tree } = open("insert.mdx", text);
    const [start, end] = range(tree.children![0]!);
    const result = insertComponent(file, "Aside", { start, end });
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, 'Intro.\n\n<Aside type="note">\n  Write the note here.\n</Aside>\n\nAfter.\n');
  });

  it("inserts a component before the first block", () => {
    const text = "---\ntitle: T\n---\n\nFirst.\n";
    const { file, tree } = open("top.mdx", text);
    const [start, end] = range(tree.children!.find((node) => node.type === "paragraph")!);
    const result = insertComponent(file, "Aside", { start, end, side: "before" });
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, '---\ntitle: T\n---\n\n<Aside type="note">\n  Write the note here.\n</Aside>\n\nFirst.\n');
  });

  it("adds an item after the one the caret is in, indented like its siblings", () => {
    const text = '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n</Steps>\n';
    const { file } = open("item.mdx", text);
    const start = text.indexOf("Body.");
    const result = insertItem(file, start, start + 5);
    assert.equal(result.status, "saved");
    assert.equal(
      (result as { text: string }).text,
      '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n  <Step title="New step">\n    Describe this step.\n  </Step>\n</Steps>\n',
    );
  });

  it("reports where the new component or item landed", () => {
    const added = (result: unknown) => {
      const { text, added } = result as { text: string; added: { start: number; end: number } };
      return text.slice(added.start, added.end);
    };
    const aside = '<Aside type="note">\n  Write the note here.\n</Aside>';
    const page = open("where.mdx", "Intro.\n\nAfter.\n");
    const [start, end] = range(page.tree.children![0]!);
    assert.equal(added(insertComponent(page.file, "Aside", { start, end })), aside);
    assert.equal(added(insertComponent(page.file, "Aside", { start, end, side: "before" })), aside);
    assert.equal(added(insertComponent(page.file, "Aside", null)), aside);

    const same = '  <Step title="New step">\n    Describe this step.\n  </Step>\n';
    const text = `<Steps>\n${same}${same}${same}</Steps>\n`;
    const steps = open("same.mdx", text);
    const second = text.indexOf("Describe", text.indexOf("Describe") + 1);
    const result = insertItem(steps.file, second, second) as { text: string; added: { start: number; end: number } };
    assert.equal(added(result), same.trim());
    assert.equal(result.added.start, `<Steps>\n${same}${same}  `.length);
  });

  const STEPS = '<Steps>\n  <Step title="One">\n    First body.\n  </Step>\n  <Step title="Two">\n    Second body.\n  </Step>\n</Steps>';

  it("removes the item a position is in and keeps its siblings", () => {
    const text = `Intro.\n\n${STEPS}\n\nAfter.\n`;
    const { file } = open("remove-item.mdx", text);
    const at = text.indexOf("Second body.");
    const result = removeComponent(file, { start: at, end: at, within: "item" });
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, 'Intro.\n\n<Steps>\n  <Step title="One">\n    First body.\n  </Step>\n</Steps>\n\nAfter.\n');
    assert.equal((result as { sibling?: boolean }).sibling, true);
  });

  it("moves a top-level block before or after another and keeps its source text", () => {
    const text = `---\ntitle: T\n---\n\nIntro.\n\n## Heading\n\n${STEPS}\n\n- one\n- two\n\nLast.\n`;
    const { file } = open("move-block.mdx", text);
    const range = (part: string) => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length });
    const inside = text.indexOf("Second body.");
    const down = moveBlock(file, { start: inside, end: inside, inner: true }, range("Last."), "after");
    assert.equal((down as { text: string }).text, "---\ntitle: T\n---\n\nIntro.\n\n## Heading\n\n- one\n- two\n\nLast.\n\n" + STEPS + "\n");
    const up = moveBlock(file, range("- one\n- two"), range("Intro."), "before");
    assert.equal((up as { text: string }).text, `---\ntitle: T\n---\n\n- one\n- two\n\nIntro.\n\n## Heading\n\n${STEPS}\n\nLast.\n`);
    const middle = moveBlock(file, range("Intro."), range("## Heading"), "after");
    assert.equal((middle as { text: string }).text, `---\ntitle: T\n---\n\n## Heading\n\nIntro.\n\n${STEPS}\n\n- one\n- two\n\nLast.\n`);
    const beside = moveBlock(file, range("Last."), { ...range("## Heading"), side: "after", skip: 0 }, "before");
    assert.equal((beside as { text: string }).text, `---\ntitle: T\n---\n\nIntro.\n\n## Heading\n\nLast.\n\n${STEPS}\n\n- one\n- two\n`);
    assert.equal(moveBlock(file, range("Intro."), range("Intro."), "after").status, "refused");
    assert.equal(moveBlock(file, range("Second body."), range("Intro."), "before").status, "stale");
  });

  it("maps every top-level block of a moved file to where its text now starts", () => {
    const text = `---\ntitle: T\n---\n\nIntro.\n\n## Heading\n\n${STEPS}\n\n- one\n- two\n\nLast.\n`;
    const { file } = open("move-map.mdx", text);
    const range = (part: string) => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length });
    for (const [block, beside, side] of [
      [range("Last."), range("Intro."), "before"],
      [range("Intro."), range("Last."), "after"],
      [{ start: text.indexOf("Second body."), end: text.indexOf("Second body."), inner: true }, range("Intro."), "before"],
    ] as const) {
      const result = moveBlock(file, block, beside, side) as { status: string; text: string; map?: [number, number, number][] };
      assert.equal(result.status, "saved");
      assert.ok(result.map && result.map.length >= 5);
      for (const [start, end, to] of result.map) assert.equal(result.text.slice(to, to + end - start), text.slice(start, end));
      const body = text.indexOf("Second body.");
      const segment = result.map.find(([start, end]) => start <= body && body <= end)!;
      assert.equal(result.text.slice(body - segment[0] + segment[2]).startsWith("Second body."), true);
    }
  });

  it("leaves out the block map when a component reference lands on a block other than a component", () => {
    const text = 'Intro.\n\n[ref]: /url\n\n<Card title="Test" />\n\nLast.\n';
    const { file } = open("move-definition.mdx", text);
    const range = (part: string) => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length });
    const result = moveBlock(file, { ...range("Intro."), side: "after", skip: 0 }, range("Last."), "after") as { map?: unknown };
    assert.equal(result.map, undefined);
  });

  it("leaves out the block map when a component reference passes an expression or fragment", () => {
    const range = (text: string, part: string) => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length });
    const expression = 'Intro.\n\n{null}\n\n<Card title="Test" />\n\nLast.\n';
    const passed = moveBlock(open("move-expression.mdx", expression).file, { ...range(expression, "Intro."), side: "after", skip: 0 }, range(expression, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(passed.status, "saved");
    assert.equal(passed.map, undefined);
    const fragment = 'Intro.\n\n<>\n<Aside>\nA.\n</Aside>\n<Card title="B" />\n</>\n\nLast.\n';
    const inner = fragment.indexOf("A.");
    const grouped = moveBlock(open("move-fragment.mdx", fragment).file, { start: inner, end: inner, inner: true }, range(fragment, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(grouped.status, "saved");
    assert.equal(grouped.map, undefined);
    const plain = 'Intro.\n\n<Card title="Test" />\n\nLast.\n';
    const named = moveBlock(open("move-named.mdx", plain).file, { ...range(plain, "Intro."), side: "after", skip: 0 }, range(plain, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(named.status, "saved");
    assert.ok(Array.isArray(named.map));
    const backward = '<Card title="Test" />\n\nIntro.\n\nLast.\n';
    const back = moveBlock(open("move-backward.mdx", backward).file, { ...range(backward, "Intro."), side: "before", skip: 0 }, range(backward, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(back.status, "saved");
    assert.ok(Array.isArray(back.map));
    const fence = "  ~~~js\n  x\n  ~~~\n\nB.\n";
    const indented = moveBlock(open("move-indented-fence.mdx", fence).file, range(fence, "~~~js\n  x\n  ~~~"), range(fence, "B."), "after") as { status: string; map?: unknown };
    assert.equal(indented.map, undefined);
    const inherited = "Intro.\n\n<constructor />\n\nLast.\n";
    const own = moveBlock(open("move-inherited.mdx", inherited).file, { ...range(inherited, "Intro."), side: "after", skip: 0 }, range(inherited, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(own.map, undefined);
    const custom = 'Intro.\n\n<Hidden />\n\n<Card title="A" />\n\nLast.\n';
    const unknown = moveBlock(open("move-custom.mdx", custom).file, { ...range(custom, "Intro."), side: "after", skip: 1 }, range(custom, "Last."), "after") as { status: string; map?: unknown };
    assert.equal(unknown.status, "saved");
    assert.equal(unknown.map, undefined);
    const quoted = "See [x].\n\n> A.\n>\n> [x]: /a\n\n> B.\n>\n> [x]: /b\n";
    const definition = moveBlock(open("move-definition-order.mdx", quoted).file, range(quoted, "> B.\n>\n> [x]: /b"), range(quoted, "> A.\n>\n> [x]: /a"), "before") as { status: string; map?: unknown };
    assert.equal(definition.status, "saved");
    assert.equal(definition.map, undefined);
  });

  it("removes an item from a position in its opening tag", () => {
    const text = `Intro.\n\n${STEPS}\n`;
    const { file } = open("remove-by-title.mdx", text);
    const start = text.indexOf('"Two"');
    const result = removeComponent(file, { start, end: start + 5, within: "item" });
    assert.equal((result as { text: string }).text, 'Intro.\n\n<Steps>\n  <Step title="One">\n    First body.\n  </Step>\n</Steps>\n');
  });

  it("removes the whole component with its last item", () => {
    const text = 'Intro.\n\n<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n</Steps>\n\nAfter.\n';
    const { file } = open("remove-last-item.mdx", text);
    const at = text.indexOf("Body.");
    const result = removeComponent(file, { start: at, end: at, within: "item" });
    assert.equal((result as { text: string }).text, "Intro.\n\nAfter.\n");
    assert.equal((result as { sibling?: boolean }).sibling, false);
  });

  it("removes an emptied item from a position between its tags", () => {
    const text = '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n  <Step title="Two">\n  </Step>\n</Steps>\n';
    const { file } = open("remove-empty-item.mdx", text);
    const at = text.indexOf('<Step title="Two">') + '<Step title="Two">'.length + 1;
    const result = removeComponent(file, { start: at, end: at, within: "item" });
    assert.equal((result as { text: string }).text, '<Steps>\n  <Step title="One">\n    Body.\n  </Step>\n</Steps>\n');
  });

  it("removes the component around a position, from an item or from its own content", () => {
    const steps = `Intro.\n\n${STEPS}\n`;
    const first = open("remove-parent.mdx", steps);
    const inItem = steps.indexOf("First body.");
    assert.equal((removeComponent(first.file, { start: inItem, end: inItem, within: "component" }) as { text: string }).text, "Intro.\n");

    const nested = '<Aside type="note">\n  Outer.\n\n  <Aside type="tip">\n    Inner.\n  </Aside>\n</Aside>\n\nAfter.\n';
    const second = open("remove-nested.mdx", nested);
    const inInner = nested.indexOf("Inner.");
    assert.equal((removeComponent(second.file, { start: inInner, end: inInner, within: "component" }) as { text: string }).text, '<Aside type="note">\n  Outer.\n</Aside>\n\nAfter.\n');
    assert.equal((removeComponent(second.file, { start: inInner, end: inInner, within: "component", up: 1 }) as { text: string }).text, "After.\n");
  });

  it("removes a component with no content of its own, counted from a neighbouring block", () => {
    const text = 'Intro.\n\n<PackageManagers pkg="a" />\n\n<PackageManagers pkg="b" />\n\nAfter.\n';
    const { file, tree } = open("remove-counted.mdx", text);
    const [introStart, introEnd] = range(tree.children![0]!);
    const [afterStart, afterEnd] = range(tree.children!.at(-1)!);
    assert.equal(
      (removeComponent(file, { start: introStart, end: introEnd, side: "after", skip: 1 }) as { text: string }).text,
      'Intro.\n\n<PackageManagers pkg="a" />\n\nAfter.\n',
    );
    assert.equal(
      (removeComponent(file, { start: afterStart, end: afterEnd, side: "before", skip: 1 }) as { text: string }).text,
      'Intro.\n\n<PackageManagers pkg="b" />\n\nAfter.\n',
    );
  });

  it("refuses to remove anything that is not a component", () => {
    const text = "Intro.\n\nMiddle.\n\nAfter.\n";
    const { file, tree } = open("remove-plain.mdx", text);
    const [start, end] = range(tree.children![0]!);
    assert.equal(removeComponent(file, { start, end, side: "after", skip: 0 }).status, "stale");
    assert.equal(removeComponent(file, { start, end: start, within: "item" }).status, "stale");
  });

  it("never inserts components into a .md page", () => {
    const { file, tree } = open("plain.md", "Intro.\n");
    const [start, end] = range(tree.children![0]!);
    assert.equal(insertComponent(file, "Aside", { start, end }).status, "refused");
  });
});

describe("review undo", () => {
  it("forgets the steps a rewind takes back instead of recording a new one", () => {
    const added = journal(900, "a", "b");
    const renamed = journal(900, "b", "c");
    const again = journal(900, "c", "d");
    const rewound = journal(900, "d", "b", true);
    assert.deepEqual(rewound.dropped, [renamed.undo, again.undo]);
    assert.equal(typeof rewound.redo, "string");
    assert.equal(rewound.undo, undefined);
    assert.equal(typeof journal(900, "b", "z", true).undo, "string");
    assert.ok(added.undo);
  });

  it("keeps one step for a typed change that is partly taken back", () => {
    const typed = journal(901, "a", "abc");
    assert.deepEqual(journal(901, "abc", "ab", typed.undo), {});
    assert.deepEqual(journal(901, "ab", "a", typed.undo).dropped, [typed.undo]);
  });

  it("records a new step when the rewound step is not the latest one", () => {
    const typed = journal(902, "a", "b");
    journal(902, "b", "c");
    assert.equal(typeof journal(902, "c", "x", typed.undo).undo, "string");
  });

  it("folds a cleared placeholder into the step that follows it", () => {
    const cleared = journal(903, "starter", "");
    assert.deepEqual(joinJournal(903, ""), { before: "starter", dropped: [cleared.undo] });
    assert.deepEqual(joinJournal(903, ""), { before: "" });
  });
});

describe("review config", () => {
  const base = { site: "https://example.com", title: "Docs" };

  it("accepts review.enabled and rejects anything else", () => {
    assert.equal(validateNimbusConfig({ ...base, review: { enabled: false } }).review?.enabled, false);
    assert.throws(() => validateNimbusConfig({ ...base, review: { enabled: "no" } }), /review\.enabled/);
    assert.throws(() => validateNimbusConfig({ ...base, review: { enable: true } }), /enable/);
  });

  it("accepts a review shortcut or false, and explains a bad one", () => {
    assert.equal(validateNimbusConfig({ ...base, review: { shortcut: "Mod+Shift+E" } }).review?.shortcut, "Mod+Shift+E");
    assert.equal(validateNimbusConfig({ ...base, review: { shortcut: false } }).review?.shortcut, false);
    assert.equal(validateNimbusConfig({ ...base, review: { shortcut: "F2" } }).review?.shortcut, "F2");
    assert.throws(() => validateNimbusConfig({ ...base, review: { shortcut: "Shift+E" } }), /typing never toggles/);
    assert.throws(() => validateNimbusConfig({ ...base, review: { shortcut: "Alt+E" } }), /Option/);
    assert.throws(() => validateNimbusConfig({ ...base, review: { shortcut: "Hyper+E" } }), /"Hyper" isn't a modifier/);
    assert.throws(() => validateNimbusConfig({ ...base, review: { shortcut: "Ctrl+Enter" } }), /"Enter" isn't a key/);
    assert.throws(() => validateNimbusConfig({ ...base, review: { shortcut: true } }), /review\.shortcut/);
  });

  it("writes script values that can't close the script or break a line", () => {
    const key = `</script><b>${String.fromCodePoint(0x2028, 0x2029)}`;
    const written = scriptValue({ key });
    assert.ok(![..."<>/", String.fromCodePoint(0x2028), String.fromCodePoint(0x2029)].some((char) => written.includes(char)));
    assert.deepEqual(JSON.parse(written), { key });
  });

  it("parses a shortcut into the keys a keydown carries", () => {
    assert.deepEqual(parseReviewShortcut("Mod+Shift+E"), { mod: true, meta: false, ctrl: false, alt: false, shift: true, code: "KeyE", key: "E" });
    assert.deepEqual(parseReviewShortcut("option + cmd + 1"), { mod: false, meta: true, ctrl: false, alt: true, shift: false, code: "Digit1", key: "1" });
    assert.equal(typeof parseReviewShortcut("Ctrl+Ctrl+E"), "string");
  });

  it("reads a request body whose characters span chunks, and stops at the size limit", async () => {
    const bytes = Buffer.from(JSON.stringify({ value: "naïve — 日本" }));
    const split = bytes.indexOf(Buffer.from("日")) + 1;
    const request = new PassThrough();
    const read = readBody(request as unknown as IncomingMessage);
    request.write(bytes.subarray(0, split));
    request.end(bytes.subarray(split));
    assert.deepEqual(await read, { value: "naïve — 日本" });

    const large = new PassThrough();
    const refused = assert.rejects(readBody(large as unknown as IncomingMessage), /too large/);
    large.end(Buffer.alloc(2_000_001, "a"));
    await refused;
  });
});

describe("review saves: line breaks", () => {
  const text = (value: string) => ({ type: "text", value });
  const kept = { type: "nbrIsland", key: "br" };

  it("edits text around a <br/> and leaves the tag and its line ending as written", () => {
    const source = "First <br/>\nSecond <br />\nThird\n";
    const { file, tree } = open("breaks.mdx", source);
    const lines = (last: string) => ({ type: "paragraph", children: [text("First "), { ...kept, key: "a" }, text("Second "), { ...kept, key: "b" }, text(last)] });
    const result = applyOps(file.id, [replace(file, tree.children![0]!, lines("Third"), [lines("Thirds")])]);
    assert.equal(result.status, "saved");
    assert.equal((result as { text: string }).text, source.replace("Third", "Thirds"));
  });

  it("changes only the typed characters in a list with a <br/> before code on the next line", () => {
    const source = "* One:<br/>\n  `code here`\n* Two\n";
    const { file, tree } = open("breaks-list.mdx", source);
    const item = (...children: unknown[]) => ({ type: "listItem", spread: false, checked: null, children: [{ type: "paragraph", children }] });
    const view = (last: string) => ({ type: "list", ordered: false, start: null, spread: false, children: [item(text("One:"), kept, { type: "inlineCode", value: "code here" }), item(text(last))] });
    const result = applyOps(file.id, [replace(file, tree.children![0]!, view("Two"), [view("Twos")])]);
    assert.equal((result as { text: string }).text, source.replace("Two", "Twos"));
  });

  it("only blames the file on disk for a refused edit when the file changed", () => {
    const { file, tree } = open("mismatch.mdx", "One.\n");
    const op = () => replace(file, tree.children![0]!, paragraph("Other."), [paragraph("Others.")]);
    assert.equal(applyOps(file.id, [op()], file.rev).status, "refused");
    assert.equal(applyOps(file.id, [op()], "000000000000").status, "stale");
  });
});

describe("review saves: the same formatting written another way", () => {
  const text = (value: string) => ({ type: "text", value });
  const node = (type: string, ...children: unknown[]) => ({ type, children });
  const link = (url: string, ...children: unknown[]) => ({ type: "link", url, children });
  const save = (name: string, source: string, before: unknown, after: unknown) => {
    const { file, tree } = open(name, source);
    const result = applyOps(file.id, [replace(file, tree.children![0]!, before, [after])], file.rev);
    return result.status === "saved" ? result.text : result;
  };

  it("edits text around, and inside, a link the file wraps in bold", () => {
    const source = "See **[the docs](/docs/) today** or *__both__*.\n";
    const view = (label: string, last: string) =>
      node("paragraph", text("See "), link("/docs/", node("strong", text(label))), node("strong", text(" today")), text(" or "), node("strong", node("emphasis", text("both"))), text(last));
    assert.equal(save("bold-link.mdx", source, view("the docs", "."), view("the docs", "!")), source.replace("*.", "*!"));
    assert.equal(save("bold-link-in.mdx", source, view("the docs", "."), view("the new docs", ".")), source.replace("the docs", "the new docs"));
  });

  it("still refuses text whose formatting differs", () => {
    const plain = node("paragraph", text("See the docs."));
    assert.deepEqual(save("not-bold.mdx", "See **the docs**.\n", plain, node("paragraph", text("See the docs!"))), { status: "refused", reason: "content" });
  });

  it("edits a spaced list that has a single item", () => {
    const source = "- One\n\n  - Inner\n\n    Body.\n";
    const list = (...children: unknown[]) => ({ type: "list", ordered: false, start: null, spread: true, children: [{ type: "listItem", spread: true, checked: null, children }] });
    const view = (body: string) => list(node("paragraph", text("One")), list(node("paragraph", text("Inner")), node("paragraph", text(body))));
    assert.equal(save("single.mdx", source, view("Body."), view("Bodies.")), source.replace("Body.", "Bodies."));
  });
});

describe("review saves: images", () => {
  const text = (value: string) => ({ type: "text", value });
  const image = (url: string, key: string | null = "0", alt = "Shot") => ({ type: "image", url, alt, title: null, key });
  const list = (label: string, ...rest: unknown[]) => ({
    type: "list",
    ordered: true,
    start: 1,
    spread: true,
    children: [{ type: "listItem", spread: true, checked: null, children: [paragraph(label), { type: "paragraph", children: rest }] }],
  });
  const shown = "/_image?href=%2Fshot.png&w=10";

  it("edits a list around an image that's shown at another address", () => {
    const source = "1. Open it.\n\n   ![Shot](~/assets/shot.png)\n";
    const { file, tree } = open("image-list.mdx", source);
    const result = applyOps(file.id, [replace(file, tree.children![0]!, list("Open it.", image(shown)), [list("Open this.", image(shown))])], file.rev);
    assert.equal((result as { text: string }).text, source.replace("it.", "this."));
  });

  it("never writes the address an image is only shown at", () => {
    const { file, tree } = open("image-paste.mdx", "One.\n");
    const pasted = (key: string | null) => ({ type: "paragraph", children: [text("One. "), image(shown, key)] });
    for (const key of [null, "9"]) assert.equal(applyOps(file.id, [replace(file, tree.children![0]!, paragraph("One."), [pasted(key)])], file.rev).status, "refused");
  });

  it("still refuses a different image", () => {
    const { file, tree } = open("image-other.mdx", "![Shot](~/assets/shot.png) One.\n");
    const view = (last: string) => ({ type: "paragraph", children: [image(shown, "0", "Other"), text(last)] });
    assert.equal(applyOps(file.id, [replace(file, tree.children![0]!, view(" One."), [view(" Two.")])], file.rev).status, "refused");
  });
});

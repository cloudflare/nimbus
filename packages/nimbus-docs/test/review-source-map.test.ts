import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fromHtml } from "hast-util-from-html";
import { markdownToHtml, mdxToJs, type Features, type HastPluginInput, type MdastPluginInput, type PluginFactoryContext } from "satteri";
import { configureAdmonitions } from "../src/_internal/admonition-processor.ts";
import { createDefaultMarkdownProcessor } from "../src/_internal/default-markdown-processor.ts";
import { REVIEW_DECORATION } from "../src/_internal/review/hooks.ts";
import { createOffsetMap } from "../src/_internal/review/offset-map.ts";
import { installReviewHooks } from "../src/_internal/review/server.ts";
import { stampPlugin } from "../src/_internal/review/stamp.ts";
import {
  blankFrontmatter,
  configureReview,
  loadedSource,
  notePreparation,
  noteSource,
  reviewFileById,
  reviewState,
  withPreparationScope,
} from "../src/_internal/review/state.ts";
import { externalLinks } from "../src/markdown/external-links.ts";
import { reviewDecoration, reviewing, reviewWrapper, trustForReview } from "../src/markdown/review.ts";
import { isTrustedPlugin } from "../src/markdown/trusted.ts";
import { tableScroll } from "../src/markdown/table-scroll.ts";
import { titleFigure } from "../src/markdown/title-figure.ts";

interface Element {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Element[];
}

const decoration = REVIEW_DECORATION.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const text = (node: Element): string =>
  node.type === "text"
    ? node.value!
    : node.properties?.[decoration] !== undefined
      ? ""
      : (node.children ?? []).map(text).join("");

function stamped(html: string): { tag: string; stamp: string; text: string }[] {
  const found: { tag: string; stamp: string; text: string }[] = [];
  const walk = (node: Element) => {
    const stamp = node.properties?.dataNbr;
    if (node.type === "element" && typeof stamp === "string") found.push({ tag: node.tagName!, stamp, text: text(node) });
    node.children?.forEach(walk);
  };
  walk(fromHtml(html, { fragment: true }) as unknown as Element);
  return found;
}

type Resolved = { status: "ok"; start: number; end: number; source: string } | { status: "stale" | "unknown" };

function resolve(stamp: string): Resolved {
  const [id, rev, range] = stamp.split(".");
  const [start, end] = range!.split("-").map(Number) as [number, number];
  const file = reviewFileById(Number(id));
  if (!file) return { status: "unknown" };
  if (file.rev !== rev) return { status: "stale" };
  return { status: "ok", start, end, source: file.text.slice(start, end) };
}

const sourceOf = (stamp: string) => {
  const result = resolve(stamp);
  assert.equal(result.status, "ok", stamp);
  return result as Extract<Resolved, { status: "ok" }>;
};

const prepare = (source: string) => source.replaceAll("](/guide/)", "](/base/guide/)");

const stamp: MdastPluginInput = (ctx) => stampPlugin({ sitePlugins: false }, ctx);

const compileMd = (prepared: string, fileURL: URL, hastPlugins: unknown[] = []) =>
  (markdownToHtml(prepared, { fileURL, mdastPlugins: [stamp], hastPlugins } as never) as unknown as { html: string }).html;

function renderMd(authored: string, fileURL: URL, extra: { hastPlugins?: unknown[] } = {}) {
  return withPreparationScope(() => {
    const prepared = notePreparation(fileURLToPath(fileURL), authored, prepare(authored), "markdown");
    return compileMd(prepared, fileURL, extra.hastPlugins);
  });
}

const prepareMdx = (authored: string, fileURL: URL) => notePreparation(fileURLToPath(fileURL), authored, prepare(authored), "mdx");

const compileMdxSource = (prepared: string, fileURL: URL, features?: Features) =>
  (mdxToJs(blankFrontmatter(prepared), { fileURL, mdastPlugins: [stamp], features } as never) as unknown as { code: string }).code;

const compileMdx = (authored: string, fileURL: URL, features?: Features) => compileMdxSource(prepareMdx(authored, fileURL), fileURL, features);

const mdxStamps = (code: string) => [...code.matchAll(/"data-nbr": "([^"]+)"/g)].map((match) => match[1]!);

const body = (original: string) => original.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---[ \t]*/, "").trim();

let root: string;
let docs: string;

before(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "nimbus-review-")));
  docs = path.join(root, "src/content/docs");
  mkdirSync(docs, { recursive: true });
  configureReview(root, (file) => file.startsWith(docs + path.sep));
  installReviewHooks(true);
  reviewState().active = true;
});

after(() => {
  installReviewHooks(false);
  rmSync(root, { recursive: true, force: true });
});

function write(name: string, content: string): URL {
  const file = path.join(docs, name);
  writeFileSync(file, content);
  return pathToFileURL(file);
}

describe("review source map", () => {
  it("maps every stamped element in a collection .md body back to its exact source", () => {
    const original = [
      "﻿---",
      "title: Limits",
      "---",
      "",
      "",
      "# Limits",
      "",
      "See [the guide](/guide/) and *emphasis* 😀 with `code` &amp; more.",
      "",
      "- one",
      "- two **bold**",
      "",
      "| Left | Right |",
      "|------|-------|",
      "| a    | b     |",
      "",
      "Same.",
      "",
      "Same.",
      "",
      "A [reference][ref] link.",
      "",
      "[ref]: /elsewhere/",
      "",
    ].join("\r\n");
    const fileURL = write("limits.md", original);
    const elements = stamped(renderMd(body(original), fileURL));
    assert.ok(elements.length >= 14, `expected stamps, got ${elements.length}`);
    const sources = elements.map((element) => sourceOf(element.stamp).source);
    assert.ok(sources.every((source) => !source.includes("title:")));
    assert.ok(sources.includes("[reference][ref]"));
    assert.ok(sources.includes("[the guide](/guide/)"));
    assert.ok(sources.includes("# Limits"));
    assert.ok(!elements.some((element) => element.tag === "p" && element.text === "one"));
    const sames = elements.filter((element) => element.tag === "p" && element.text === "Same.");
    assert.deepEqual(
      sames.map((same) => sourceOf(same.stamp).start),
      [original.indexOf("Same."), original.lastIndexOf("Same.")],
    );
    const header = elements.find((element) => element.tag === "th" && element.text.trim() === "Left")!;
    assert.equal(sourceOf(header.stamp).source, "| Left ");
  });

  it("maps a trimmed collection body past frontmatter that repeats its text", () => {
    const original = "---\ntitle: Same.\n---\n\nSame.\n";
    const fileURL = write("frontmatter.md", original);
    const [paragraph] = stamped(renderMd(body(original), fileURL));
    assert.equal(sourceOf(paragraph!.stamp).start, 22);
  });

  it("maps a page whose frontmatter is blanked in place, as Astro does for pages", () => {
    const original = "---\ntitle: Same.\n---\n\nSame.\n";
    const fileURL = write("blanked.md", original);
    const [paragraph] = stamped(renderMd(blankFrontmatter(original), fileURL));
    assert.equal(sourceOf(paragraph!.stamp).start, 22);
  });

  it("stamps nothing when the compiled text has no preparation from the file on disk", () => {
    const fileURL = write("unprepared.md", "One.\n\nTwo.\n");
    assert.ok(!compileMd("One.\n\nTwo.\n", fileURL).includes("data-nbr"));
  });

  it("stamps nothing when the file changed between reading and preparing, even if it prepares the same", () => {
    const fileURL = write("race.md", "[Guide](guide.md?new)\n");
    assert.ok(!renderMd("[Guide](guide.md?old)\n", fileURL).includes("data-nbr"));
  });

  it("stamps nested nodes that share a range with the same source", () => {
    const fileURL = write("strong.md", "**hello**\n\nline  \nbreak\n");
    const elements = stamped(renderMd("**hello**\n\nline  \nbreak\n", fileURL));
    const strong = elements.find((element) => element.tag === "strong")!;
    const paragraph = elements.find((element) => element.tag === "p" && element.text === "hello")!;
    assert.equal(sourceOf(strong.stamp).source, "**hello**");
    assert.equal(sourceOf(paragraph.stamp).source, "**hello**");
    const broken = elements.find((element) => element.tag === "p" && element.text.startsWith("line"))!;
    assert.equal(sourceOf(broken.stamp).source, "line  \nbreak");
  });

  it("marks external link arrows as decorations, outside the link's text", () => {
    const fileURL = write("external.md", "Read [Guide](https://example.org) first.\n");
    const html = renderMd("Read [Guide](https://example.org) first.\n", fileURL, { hastPlugins: [externalLinks()] });
    assert.ok(html.includes(REVIEW_DECORATION));
    const link = stamped(html).find((element) => element.tag === "a")!;
    assert.equal(link.text, "Guide");
    assert.equal(sourceOf(link.stamp).source, "[Guide](https://example.org)");
  });

  it("stamps thematic breaks, so a rule keeps its place in the source", () => {
    const original = "Above.\n\n---\n\nBelow.\n";
    const fileURL = write("rule-stamp.md", original);
    const rule = stamped(renderMd(original, fileURL)).find((element) => element.tag === "hr")!;
    assert.equal(sourceOf(rule.stamp).source, "---");
  });

  it("doesn't stamp code fences", () => {
    const original = "- item\n\nText.\n\n```js\nconst a = 1;\n```\n";
    const fileURL = write("fence.md", original);
    assert.ok(!/<(pre|code)[^>]*data-nbr/.test(renderMd(original, fileURL)));
  });

  it("maps a long page with hundreds of rewritten links", () => {
    const original = Array.from({ length: 300 }, (_, i) => `Line ${i} [link](/guide/).`).join("\n\n") + "\n\nLast.\n";
    const fileURL = write("long.md", original);
    const last = stamped(renderMd(original, fileURL)).find((element) => element.text === "Last.")!;
    assert.equal(sourceOf(last.stamp).start, original.lastIndexOf("Last."));
  });

  it("stamps .mdx through components", () => {
    const original = '---\ntitle: Card\n---\n\nWait...\n\n<Card title="T">\n\nInside **card** text.\n\n</Card>\n';
    const fileURL = write("card.mdx", original);
    const sources = mdxStamps(compileMdx(original, fileURL, { smartPunctuation: false })).map((item) => sourceOf(item).source);
    assert.ok(sources.includes("Wait..."));
    assert.ok(sources.includes("Inside **card** text."));
    assert.ok(!sources.some((source) => source.includes("<Card")));
  });

  it("maps .mdx a site's own Vite plugin rewrote before Nimbus, leaving only the rewritten blocks unstamped", () => {
    const original = [
      "---",
      "title: Tabs",
      "---",
      "",
      "Read [the guide](/guide/) first.",
      "",
      "<Tabs>",
      '<TabItem label="Python" icon="seti:python">',
      "",
      "Inside the **tab**.",
      "",
      "</TabItem>",
      "</Tabs>",
      "",
      'Its icon is "seti:python" today.',
      "",
      "Last words.",
      "",
    ].join("\n");
    const fileURL = write("rewritten.mdx", original);
    const rewritten = original.replaceAll('"seti:python"', '"vscode-icons:file-type-python"');
    const compile = (transform: object) =>
      mdxStamps(
        compileMdxSource(notePreparation(fileURLToPath(fileURL), rewritten, prepare(rewritten), "mdx", loadedSource(transform)), fileURL, {
          smartPunctuation: false,
        }),
      );
    assert.deepEqual(compile({}), [], "no stamps without the text the transform started from");
    const transform = {};
    noteSource(transform, original);
    noteSource(transform, rewritten);
    const sources = compile(transform).map((item) => sourceOf(item).source);
    assert.ok(sources.includes("Read [the guide](/guide/) first."));
    assert.ok(sources.includes("Inside the **tab**."));
    assert.ok(sources.includes("Last words."));
    assert.ok(!sources.some((source) => source.includes("seti") || source.includes("vscode-icons")));
  });

  it("locks the blocks beside one a site's Vite plugin adds, removes or swaps, so no edit lands on another copy of the text", () => {
    const section = (note: string) => `## Setup\n\nRun.\n\n${note}\n`;
    const original = `${section("Linux only.")}\n<First />\n\n<Second />\n\n<Aside>\n\nNote.\n\n</Aside>\n\n${section("Mac only.")}`;
    const fileURL = write("sections.mdx", original);
    const sources = (rewritten: string) =>
      mdxStamps(compileMdxSource(notePreparation(fileURLToPath(fileURL), rewritten, rewritten, "mdx", original), fileURL)).map((item) => sourceOf(item).source);
    assert.deepEqual(sources(section("Mac only.")), []);
    assert.deepEqual(sources(original.replace("<First />", "Generated.\n\n<First />")), []);
    assert.deepEqual(sources(original.replace("<First />", "")), []);
    assert.deepEqual(sources(original.replace("<First />", "Generated.")), []);
    assert.deepEqual(sources(original.replace("<First />", '<First icon="new" />')), ["Linux only.", "Note.", "Mac only."]);
    assert.deepEqual(sources(original.replace("Note.", "Note.\n\nGenerated.")), ["Linux only.", "Mac only."]);
  });

  it("locks repeated text a site's Vite plugin may have moved", () => {
    const fileURL = write("moved.mdx", "");
    const sources = (original: string, rewritten: string) => {
      write("moved.mdx", original);
      return mdxStamps(compileMdxSource(notePreparation(fileURLToPath(fileURL), rewritten, rewritten, "mdx", original), fileURL)).map((item) => sourceOf(item).source);
    };
    const sections = (...names: string[]) => names.map((name) => `## ${name}\n\nRun.\n`).join("\n");
    assert.deepEqual(sources(sections("Linux", "Mac"), sections("Mac", "Linux")), []);
    assert.deepEqual(sources(sections("Linux", "Mac"), sections("Mac", "Windows")), []);
    const steps = (...names: string[]) => names.map((name) => `<Step name="${name}">\n\nRun.\n\n</Step>\n`).join("\n");
    assert.deepEqual(sources(`${steps("a", "b")}\nLast.\n`, `${steps("b", "a")}\nLast.\n`), ["Last."]);
  });

  it("locks a paragraph a site's Vite plugin shortened", () => {
    const original = "The quick brown fox.\n\nLast words.\n";
    const fileURL = write("shortened.mdx", original);
    const rewritten = original.replace("The quick ", "");
    const stamps = mdxStamps(compileMdxSource(notePreparation(fileURLToPath(fileURL), rewritten, rewritten, "mdx", original), fileURL));
    assert.deepEqual(stamps.map((item) => sourceOf(item).source), ["Last words."]);
  });

  it("forgets how an .mdx source mapped once the file has changed under it", () => {
    const original = "Run.\n\nMac only.\n";
    const fileURL = write("prepended.mdx", original);
    const file = fileURLToPath(fileURL);
    assert.equal(mdxStamps(compileMdxSource(notePreparation(file, original, original, "mdx", original), fileURL)).length, 2);
    write("prepended.mdx", `Run.\n\nLinux only.\n\n${original}`);
    assert.deepEqual(mdxStamps(compileMdxSource(notePreparation(file, original, original, "mdx", original), fileURL)), []);
  });

  it("never maps a stale .mdx render onto matching text in the current file", () => {
    const section = (heading: string, note: string) => `## ${heading}\n\nRun.\n\n${note}\n`;
    const stale = `${section("Setup", "Linux only.")}\n${section("Setup", "Mac only.")}`;
    const current = section("Setup", "Mac only.");
    const fileURL = write("stale.mdx", current);
    const older = {};
    noteSource(older, stale);
    const newer = {};
    noteSource(newer, current);
    const prepared = notePreparation(fileURLToPath(fileURL), stale, prepare(stale), "mdx", loadedSource(older));
    assert.deepEqual(mdxStamps(compileMdxSource(prepared, fileURL)), [], "an older transform finishing after a newer one started");
  });

  it("gives an emptied text holder no caret when its source still has text", () => {
    const original = "Before.\n\n<Aside>Existing</Aside>\n\nAfter.\n";
    const emptied = original.replace("Existing", "");
    const fileURL = write("emptied.mdx", original);
    const prepared = notePreparation(fileURLToPath(fileURL), emptied, emptied, "mdx", original);
    const sources = mdxStamps(compileMdxSource(prepared, fileURL)).map((item) => sourceOf(item).source);
    assert.deepEqual(sources, ["Before.", "After."]);
  });

  it("reports a stamp from an older revision as stale", () => {
    const fileURL = write("stale.md", "One.\n\nTwo.\n");
    const two = stamped(renderMd("One.\n\nTwo.\n", fileURL)).find((element) => element.text === "Two.")!;
    write("stale.md", "One.\n\nTwo.\n\nTwo.\n");
    assert.equal(resolve(two.stamp).status, "stale");
  });

  it("doesn't follow a file ID to another file through a symlink", () => {
    const first = write("first.md", "Same.\n");
    write("second.md", "Same.\n");
    const [paragraph] = stamped(renderMd("Same.\n", first));
    assert.equal(resolve(paragraph!.stamp).status, "ok");
    unlinkSync(path.join(docs, "first.md"));
    symlinkSync(path.join(docs, "second.md"), path.join(docs, "first.md"));
    assert.equal(resolve(paragraph!.stamp).status, "unknown");
  });

  it("leaves pages unstamped until review mode is used, and files outside reviewed folders always", () => {
    reviewState().active = false;
    const fileURL = write("off.md", "Hello.\n");
    assert.ok(!renderMd("Hello.\n", fileURL).includes("data-nbr"));
    const offLinks = (markdownToHtml("[a](https://example.org)\n", { hastPlugins: [externalLinks()] }) as unknown as { html: string }).html;
    assert.ok(!offLinks.includes(REVIEW_DECORATION));
    reviewState().active = true;
    const outside = path.join(root, "notes.md");
    writeFileSync(outside, "Hello.\n");
    assert.ok(!renderMd("Hello.\n", pathToFileURL(outside)).includes("data-nbr"));
  });

  it("binds each .md render to its own preparation, however renders interleave", async () => {
    const fileURL = write("pending.md", "[Guide](guide.md?new)\n");
    const file = fileURLToPath(fileURL);
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => (release = resolve));
    const older = withPreparationScope(async () => {
      const prepared = notePreparation(file, "[Guide](guide.md?old)\n", "[Guide](/guide/)\n", "markdown");
      await barrier;
      return compileMd(prepared, fileURL);
    });
    const newer = withPreparationScope(async () => {
      const prepared = notePreparation(file, "[Guide](guide.md?new)\n", "[Guide](/guide/)\n", "markdown");
      await Promise.resolve();
      release();
      return compileMd(prepared, fileURL);
    });
    const [olderHtml, newerHtml] = await Promise.all([older, newer]);
    assert.ok(!olderHtml.includes("data-nbr"), "the older render, prepared from a stale read, stamps nothing");
    const [link] = stamped(newerHtml);
    assert.equal(sourceOf(link!.stamp).source, "[Guide](guide.md?new)");
  });

  it("matches an .mdx compile to a preparation only by its exact input", () => {
    const fileURL = write("fruit.mdx", "Grape.\n");
    prepareMdx("Grape.\n", fileURL);
    assert.ok(!compileMdxSource("Peach.\n", fileURL).includes("data-nbr"), "a stale input of the same length");
    const [item] = mdxStamps(compileMdxSource("Grape.\n", fileURL));
    assert.equal(sourceOf(item!).source, "Grape.");
  });

  it("maps identical compiler input from two revisions into the current file", () => {
    const fileURL = write("identical.mdx", "[Guide](guide.md?new)\n");
    prepareMdx("[Guide](guide.md?old)\n", fileURL);
    const prepared = prepareMdx("[Guide](guide.md?new)\n", fileURL);
    const sources = mdxStamps(compileMdxSource(prepared, fileURL)).map((item) => sourceOf(item).source);
    assert.ok(sources.includes("[Guide](guide.md?new)"), "the page is the same; the current file is what an edit changes");
  });

  it("compiles .mdx byte for byte as without review mode, a fence ending the file included", () => {
    const original = "Text.\n\n~~~js\nhello";
    const fileURL = write("fence-eof.mdx", original);
    reviewState().active = false;
    const plain = (mdxToJs(original, {}) as unknown as { code: string }).code;
    reviewState().active = true;
    const prepared = prepareMdx(original, fileURL);
    assert.equal(prepared, original);
    const reviewed = compileMdxSource(prepared, fileURL).replace(/"data-nbr":\s*"[^"]+",?\s*/g, "");
    assert.equal(reviewed.replace(/\s+/g, ""), plain.replace(/\s+/g, ""));
  });

  it("stamps the current revision when an older compile finishes last", () => {
    const fileURL = write("order.mdx", "Apple.\n");
    const apple = prepareMdx("Apple.\n", fileURL);
    write("order.mdx", "Grape.\n");
    const grape = prepareMdx("Grape.\n", fileURL);
    const [item] = mdxStamps(compileMdxSource(grape, fileURL));
    compileMdxSource(apple, fileURL);
    assert.equal(sourceOf(item!).source, "Grape.");
  });

  it("doesn't stamp elements whose text comes from expressions", () => {
    const original = 'Same{"Same"}Same\n\nPlain.\n';
    const fileURL = write("expression.mdx", original);
    const stamps = mdxStamps(compileMdx(original, fileURL));
    assert.deepEqual(
      stamps.map((item) => sourceOf(item).source),
      ["Plain."],
    );
  });

  it("parses frontmatter the way Astro does, even values that look like MDX", () => {
    const original = '\n---\ntitle: "{"\n---\n\nSame.\n';
    const fileURL = write("brace.mdx", original);
    const [item] = mdxStamps(compileMdx(original, fileURL));
    assert.equal(sourceOf(item!).start, original.lastIndexOf("Same."));
  });

  it("maps line endings, footnotes and containers exactly", () => {
    const original = "first\r\nsecond\r\n\r\nNote[^1].\r\n\r\n- has `a  b` code\r\n\r\n[^1]: The note.\r\n";
    const fileURL = write("rendered.md", original);
    const elements = stamped(renderMd(original, fileURL));
    const lines = elements.find((element) => element.tag === "p" && element.text.startsWith("first"))!;
    assert.equal(sourceOf(lines.stamp).source, "first\r\nsecond");
    const item = elements.find((element) => element.tag === "li")!;
    assert.equal(sourceOf(item.stamp).source, "- has `a  b` code");
  });

  it("finds the body after empty frontmatter followed by a thematic break", () => {
    const original = "---\n---\n\nSame.\n\n---\n\nAfter.\n";
    const fileURL = write("rule.md", original);
    for (const authored of [blankFrontmatter(original), "Same.\n\n---\n\nAfter."]) {
      const elements = stamped(renderMd(authored, fileURL));
      const afterRule = elements.find((element) => element.text === "After.")!;
      assert.equal(sourceOf(afterRule.stamp).start, original.indexOf("After."));
      const same = elements.find((element) => element.text === "Same.")!;
      assert.equal(sourceOf(same.stamp).start, original.indexOf("Same."));
    }
  });

  it("stamps every element that shares a range through later passes", () => {
    const original = "- item\n\n**hello**\n\n![a](one.png) ![b](two.png)\n";
    const fileURL = write("shared.md", original);
    const elements = stamped(renderMd(original, fileURL, { hastPlugins: [titleFigure()] }));
    for (const tag of ["ul", "li", "p", "strong"]) assert.ok(elements.some((element) => element.tag === tag), tag);
    for (const element of elements) assert.equal(resolve(element.stamp).status, "ok", element.tag);
  });

  it("maps Astro's other frontmatter forms and a BOM kept in page input", () => {
    for (const [name, original] of [
      ["toml.md", "+++\ntitle = 'Same.'\n+++\n\nSame.\n"],
      ["empty.md", "---\n---\n\nSame.\n"],
    ] as const) {
      const fileURL = write(name, original);
      for (const authored of ["Same.", blankFrontmatter(original)]) {
        const [paragraph] = stamped(renderMd(authored, fileURL));
        assert.equal(sourceOf(paragraph!.stamp).start, original.lastIndexOf("Same."), name);
      }
    }
    const withBom = "﻿---\ntitle: Same.\n---\n\nSame.\n";
    const fileURL = write("bom.md", withBom);
    const [paragraph] = stamped(renderMd(blankFrontmatter(withBom), fileURL));
    assert.equal(sourceOf(paragraph!.stamp).start, withBom.lastIndexOf("Same."));
  });

  it("keeps the map when one line is too heavily rewritten to align", () => {
    const original = `${"[x](/guide/) ".repeat(201)}\n\nSame.\n`;
    const fileURL = write("dense.md", original);
    const same = stamped(renderMd(original, fileURL)).find((element) => element.text === "Same.")!;
    assert.equal(sourceOf(same.stamp).start, original.lastIndexOf("Same."));
  });

  it("stamps nothing when the site adds its own Markdown plugins, even ones named like Nimbus's", () => {
    const fileURL = write("plugins.md", "Text.\n");
    const html = (processor: ReturnType<typeof createDefaultMarkdownProcessor>) =>
      withPreparationScope(() => {
        notePreparation(fileURLToPath(fileURL), "Text.\n", "Text.\n", "markdown");
        return (
          markdownToHtml("Text.\n", {
            fileURL,
            mdastPlugins: processor.options.mdastPlugins,
            hastPlugins: processor.options.hastPlugins,
          }) as unknown as { html: string }
        ).html;
      });
    assert.ok(html(createDefaultMarkdownProcessor({ hastPlugins: [tableScroll()] })).includes("data-nbr"));
    const impostor = { name: "nimbus:reorder", element: { filter: ["p"], visit() {} } };
    assert.ok(!html(createDefaultMarkdownProcessor({ hastPlugins: [impostor as never] })).includes("data-nbr"));
    const extra = { name: "extra", element: { filter: ["p"], visit() {} } };
    const late: unknown[] = [];
    const nested = createDefaultMarkdownProcessor({ hastPlugins: [tableScroll(), late as never] });
    assert.ok(html(nested).includes("data-nbr"));
    late.push(extra);
    assert.ok(!html(nested).includes("data-nbr"));
    for (const slot of ["hastPlugins", "mdastPlugins"] as const) {
      const processor = createDefaultMarkdownProcessor({ hastPlugins: [tableScroll()] });
      const admonished = configureAdmonitions(processor, { contentDirs: ["/docs"] });
      assert.ok(html(processor).includes("data-nbr"));
      assert.ok(html(admonished).includes("data-nbr"));
      (admonished.options[slot] as unknown[]).push({ name: "extra" });
      assert.ok(!html(admonished).includes("data-nbr"), slot);
    }
  });

  it("stamps pages whose own HTML plugins are marked with trustForReview, and tells them review is on", () => {
    const source = "## Title\n\n| A |\n| - |\n| 1 |\n";
    const fileURL = write("trusted.md", source);
    const seen: boolean[] = [];
    const wrap = (ctx: PluginFactoryContext): HastPluginInput => ({
      name: "site-wrap",
      element: {
        filter: ["h2"],
        visit(node: never) {
          seen.push(reviewing(ctx));
          return { type: "element", tagName: "div", properties: reviewWrapper(ctx, { className: ["wrap"] }), children: [node, { type: "element", tagName: "a", properties: reviewDecoration(ctx, { href: "#title" }), children: [{ type: "text", value: "#" }] }] } as never;
        },
      },
    });
    const html = (hastPlugins: unknown[]) =>
      withPreparationScope(() => {
        notePreparation(fileURLToPath(fileURL), source, source, "markdown");
        const processor = createDefaultMarkdownProcessor({ hastPlugins: hastPlugins as never });
        return (markdownToHtml(source, { fileURL, mdastPlugins: processor.options.mdastPlugins, hastPlugins: processor.options.hastPlugins }) as unknown as { html: string }).html;
      });
    const trusted = trustForReview(wrap);
    assert.equal(trusted.name, "wrap");
    const reviewed = html([trusted]);
    assert.match(reviewed, /<div class="wrap" data-nbr-wrapper=""><h2 data-nbr="[^"]+"/);
    assert.match(reviewed, /<a href="#title" data-nbr-decoration="">/);
    assert.deepEqual(seen, [true]);
    assert.ok(!html([wrap]).includes("data-nbr"));
    assert.ok(!html([trustForReview(wrap), { name: "other", element: { filter: ["p"], visit() {} } }]).includes("data-nbr"));
    reviewState().active = false;
    const off = html([trusted]);
    reviewState().active = true;
    assert.ok(off.startsWith('<div class="wrap"><h2>Title</h2><a href="#title">#</a></div>'));
    assert.ok(!off.includes("data-nbr"));
    assert.deepEqual(seen, [true, false, false, false]);
    assert.equal(isTrustedPlugin(trusted, "mdast"), false);
    const nimbusOwn = tableScroll();
    assert.equal(trustForReview(nimbusOwn), nimbusOwn);
    assert.throws(() => trustForReview([wrap] as never), TypeError);
  });

  it("stamps nothing once review hooks are removed, as in a build", () => {
    installReviewHooks(false);
    const fileURL = write("build.md", "Text.\n");
    const html = withPreparationScope(() => {
      notePreparation(fileURLToPath(fileURL), "Text.\n", "Text.\n", "markdown");
      const processor = createDefaultMarkdownProcessor({});
      return (markdownToHtml("Text.\n", { fileURL, mdastPlugins: processor.options.mdastPlugins }) as unknown as { html: string }).html;
    });
    installReviewHooks(true);
    reviewState().active = true;
    assert.ok(!html.includes("data-nbr"));
  });
});

describe("review offset map", () => {
  it("maps every surviving character to itself across random rewrites", () => {
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let round = 0; round < 200; round++) {
      const original = Array.from({ length: 300 }, () => "ab [](\n "[Math.floor(random() * 8)]).join("");
      let compiled = original;
      for (let edit = 0; edit < 4; edit++) {
        const at = Math.floor(random() * compiled.length);
        compiled = compiled.slice(0, at) + "XY".slice(0, edit % 3) + compiled.slice(at + (edit % 2));
      }
      const map = createOffsetMap(original, compiled)!;
      for (let offset = 0; offset < compiled.length; offset++) {
        const from = map.toOriginal(offset, "start");
        const to = map.toOriginal(offset + 1, "end");
        if (from === undefined || to === undefined || to - from !== 1) continue;
        assert.equal(original[from], compiled[offset]);
      }
    }
  });
});

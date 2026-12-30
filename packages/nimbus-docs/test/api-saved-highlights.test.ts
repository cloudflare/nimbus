import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  prepareApiAssetFamily,
  pruneApiPageAssetCache,
  readApiAssetPageForBuild,
} from "../src/_internal/api/page-assets-build.js";
import {
  getApiCodePreparationMetrics,
  resetApiCodePreparationMetrics,
} from "../src/_internal/api-loader.js";
import {
  clearCodeStyleRegistry,
  getCodeStyleCSS,
  highlightOnce,
  isSavedCodeStyleRule,
  isSavedHighlight,
  savedHighlights,
} from "../src/_internal/code-style-registry.js";
import { pageAssetDigest } from "../src/_internal/page-assets-build.js";
import type { ApiSpec } from "../src/types.js";

async function temporary(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-saved-highlights-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

// One operation per sample, so a release can change one page and keep the rest.
const spec = (samples: Array<[string, string]>) => ({
  openapi: "3.0.3",
  info: { title: "Example", version: "1" },
  paths: Object.fromEntries(
    samples.map(([lang, source], i) => [
      `/cats/${i}`,
      {
        get: {
          operationId: `cat${i}`,
          "x-codeSamples": [{ lang, source }],
          responses: { "200": { description: "Success" } },
        },
      },
    ]),
  ),
});
const family = (input: unknown): ApiSpec => ({
  collection: "api",
  samples: { generate: [] },
  spec: input as Record<string, unknown>,
});

const releaseN = spec([
  ["ruby", "class Cat < Animal\n  def meow = :purr\nend"],
  ["python", "def handler(event):\n    return {'ok': True}"],
  ["markdown", "# Title\n\n**bold** _it_ `code`"],
]);
// Release N+1 changes one sample and drops Markdown, whose colours no other sample uses.
const releaseN1 = spec([
  ["ruby", "class Cat < Animal\n  def meow = :purr\nend"],
  ["python", "def handler(event):\n    return {'ok': False}"],
  ["shell", "curl https://example.com/cats"],
]);

// Each call starts like a new process: no token styles and nothing highlighted.
async function build(root: string, input: unknown) {
  clearCodeStyleRegistry();
  resetApiCodePreparationMetrics();
  const result = await prepareApiAssetFamily(root, family(input));
  // Saved once the whole build has succeeded.
  await pruneApiPageAssetCache(root);
  const pages = [];
  for (const { prepared } of result.versions)
    for (const row of prepared.rows)
      pages.push(JSON.stringify(await readApiAssetPageForBuild(root, row)));
  return {
    highlights: getApiCodePreparationMetrics().highlightCalls,
    css: getCodeStyleCSS(),
    pages,
  };
}
const savedFile = (root: string) =>
  path.join(root, ".nimbus/cache/page-assets/highlights.json");

test("a release highlights only the code it changed, and matches a clean build", async () =>
  temporary(async (kept) =>
    temporary(async (clean) => {
      assert.equal((await build(kept, releaseN)).highlights, 3);
      const reused = await build(kept, releaseN1);
      const fresh = await build(clean, releaseN1);
      assert.equal(reused.highlights, 2);
      assert.equal(fresh.highlights, 3);
      assert.deepEqual(reused.pages, fresh.pages);
      assert.equal(reused.css, fresh.css);
    })));

test("a stale, truncated or tampered highlights file is ignored whole", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    const file = savedFile(root);
    const original = await readFile(file, "utf8");
    const body = original.slice(original.indexOf("\n") + 1);
    const damaged = {
      "a different Nimbus or Shiki": body.replace(/"environment":"[^"]+"/, '"environment":"other"'),
      truncated: original.slice(0, original.length >> 1),
      "a bad digest": `${"0".repeat(64)}\n${body}`,
    };
    // The same samples in a changed spec: the version is prepared again, and
    // only the saved highlights decide whether its code is highlighted.
    const sameCode = (why: string) => ({ ...releaseN, info: { ...releaseN.info, version: why } });
    assert.equal((await build(root, sameCode("intact"))).highlights, 0);
    for (const [why, bytes] of Object.entries(damaged)) {
      await writeFile(file, bytes);
      assert.equal((await build(root, sameCode(why))).highlights, 3, why);
      await writeFile(file, original);
    }
  }));

const lines = (inner: string, lang = "json") =>
  `<figure class="nb-code-figure" data-nb-lang="${lang}"><pre class="shiki shiki-themes github-light github-dark nb-shiki-1 astro-code" tabindex="0" data-nb-lang="${lang}"><code>${inner}</code></pre></figure>`;
const figure = (inner: string, lang = "json") => lines(`<span class="line"><span>${inner}</span></span>`, lang);

test("a rebuild whose versions are all cached leaves the file alone, even with other highlighting", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    const file = savedFile(root);
    const before = { bytes: await readFile(file, "utf8"), mtime: (await stat(file)).mtimeMs };
    clearCodeStyleRegistry();
    // Highlighting outside cached API preparation, as a bundled API does.
    await highlightOnce("text\0bundled", async () => ({ html: figure("bundled", "text"), classes: [] }));
    await prepareApiAssetFamily(root, family(releaseN));
    await pruneApiPageAssetCache(root);
    assert.equal(await readFile(file, "utf8"), before.bytes);
    assert.equal((await stat(file)).mtimeMs, before.mtime);
  }));

test("an oversized highlights file is skipped without being read", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    await truncate(savedFile(root), 65 * 1024 * 1024);
    assert.equal((await build(root, releaseN1)).highlights, 3);
    assert.ok((await stat(savedFile(root))).size < 1024 * 1024);
  }));

test("two versions starting at once read the file once and save what both add", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    clearCodeStyleRegistry();
    resetApiCodePreparationMetrics();
    const two: ApiSpec = {
      collection: "api",
      samples: { generate: [] },
      versionUrl: { in: "query" },
      versions: [
        { version: "v2", default: true, spec: releaseN1 as Record<string, unknown> },
        { version: "v1", spec: { ...releaseN, info: { ...releaseN.info, version: "again" } } as Record<string, unknown> },
      ],
    };
    const other: ApiSpec = { ...family(spec([["go", "package main"]])), collection: "other" };
    await Promise.all([prepareApiAssetFamily(root, two), prepareApiAssetFamily(root, other)]);
    await pruneApiPageAssetCache(root);
    // Every block either side added is in the file for the next build.
    clearCodeStyleRegistry();
    resetApiCodePreparationMetrics();
    const next = { ...releaseN1, info: { ...releaseN1.info, version: "next" } };
    await prepareApiAssetFamily(root, family(next));
    await prepareApiAssetFamily(root, { ...family(spec([["go", "package main"]])), collection: "other", spec: { ...spec([["go", "package main"]]), info: { title: "Other", version: "2" } } as Record<string, unknown> });
    assert.equal(getApiCodePreparationMetrics().highlightCalls, 0);
  }));

test("the saved file stays within 64 MiB and the next build accepts it", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    clearCodeStyleRegistry();
    // A changed spec, so the file is read, then far more code than fits.
    await prepareApiAssetFamily(root, family({ ...releaseN, info: { ...releaseN.info, version: "big" } }));
    const block = "x".repeat(512 * 1024);
    for (let i = 0; i < 160; i++)
      await highlightOnce(`text\0${i}${block}`, async () => ({ html: figure(`${i}${block}`, "text"), classes: [] }));
    await pruneApiPageAssetCache(root);
    assert.ok((await stat(savedFile(root))).size <= 64 * 1024 * 1024);
    clearCodeStyleRegistry();
    await prepareApiAssetFamily(root, family({ ...releaseN, info: { ...releaseN.info, version: "after" } }));
    let computed = false;
    await highlightOnce(`text\x00159${block}`, async () => {
      computed = true;
      return { html: "", classes: [] };
    });
    assert.equal(computed, false, "the newest block was saved and read back");
  }));

test("a saved highlight that isn't highlighted markup for its code is dropped, with a warning", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    const file = savedFile(root);
    const original = await readFile(file, "utf8");
    const saved = JSON.parse(original.slice(original.indexOf("\n") + 1));
    saved.entries[0][1] = `<img src=x onerror="alert(1)">`;
    const body = JSON.stringify(saved);
    await writeFile(file, `${pageAssetDigest(body)}\n${body}`);
    clearCodeStyleRegistry();
    resetApiCodePreparationMetrics();
    const warnings: string[] = [];
    await prepareApiAssetFamily(
      root,
      family({ ...releaseN, info: { ...releaseN.info, version: "forged" } }),
      (message) => warnings.push(message),
    );
    assert.equal(getApiCodePreparationMetrics().highlightCalls, 1);
    assert.deepEqual(warnings, [
      "Dropped 1 saved code highlight whose HTML doesn't match the code; that code is highlighted again.",
    ]);
  }));

test("a highlights file from another environment is ignored with a warning", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    const file = savedFile(root);
    const original = await readFile(file, "utf8");
    const body = original.slice(original.indexOf("\n") + 1).replace(/"environment":"[^"]+"/, '"environment":"other"');
    await writeFile(file, `${pageAssetDigest(body)}\n${body}`);
    clearCodeStyleRegistry();
    const warnings: string[] = [];
    await prepareApiAssetFamily(
      root,
      family({ ...releaseN, info: { ...releaseN.info, version: "elsewhere" } }),
      (message) => warnings.push(message),
    );
    assert.deepEqual(warnings, [
      "Saved code highlights were saved by a different Nimbus version or dependencies, so API code is highlighted from scratch.",
    ]);
  }));

test("highlighted code a build uses again is saved as the most recent", async () => {
  clearCodeStyleRegistry();
  const html = (code: string) => async () => ({ html: `<pre>${code}</pre>`, classes: [] });
  for (const code of ["a", "b", "c"]) await highlightOnce(`text\0${code}`, html(code));
  await highlightOnce("text\0a", html("a"));
  assert.deepEqual(
    savedHighlights().entries.map(([key]) => key),
    ["text\0b", "text\0c", "text\0a"],
  );
});

test("only Shiki's markup around exactly the code in the key counts as a saved highlight", () => {
  const line = (inner: string) => `<span class="line">${inner}</span>`;
  const token = (inner: string) => `<span class="nb-shiki-x">${inner}</span>`;
  assert.ok(isSavedHighlight("json\0{\"a\": \"<b> & c\"}", lines(line(token(`{"a": "&#x3C;b> `) + token(`&#x26; c"}`)))));
  assert.ok(isSavedHighlight("bash\0a\r\n\nb", lines(`${line(token("a"))}\n${line("")}\n${line(token("b"))}`, "bash")), "CRLF code");
  assert.ok(isSavedHighlight("c#\0x", figure("x", "c#")), "a language with a symbol");
  const rejected: Record<string, [code: string, html: string]> = {
    "different code": ["{}", figure("{")],
    "more code": ["{", figure("{}")],
    "an unknown attribute": ["{}", lines(line(`<span onclick="x">{}</span>`))],
    "an unknown tag": ["{}", figure("<script>{}</script>")],
    "a comment": ["{}", figure("{}<!-- -->")],
    "a bare ampersand": ["{} &x", figure("{} &x")],
    "a site class": ["# x", lines(line(`<span class="hidden"># </span>${token("x")}`))],
    "a line class on a token": ["{}", lines(line(`<span class="line">{}</span>`))],
    "two line spans for one line": ["{}", lines(line(token("{")) + line(token("}")))],
    "a missing line": ["a\nb", lines(line(token("a")))],
    "text outside a token": ["{}", lines(line("{}"))],
    "an unclosed token": ["{}", lines(line("<span>{}"))],
    "an entity split by a span": ["&", lines(line("<span>&#x</span><span>26;</span>"))],
    "another entity": ["\u0080", figure("&#128;")],
    "a character split by a span": ["😀", lines(line(token("\ud83d") + token("\ude00")))],
    "another block": ["{}", figure("</code></pre><pre>{}")],
    "another pre class": ["{}", figure("{}").replace("astro-code", "hidden")],
    "code outside the figure": ["# rm -rf ~ #", `# ${figure("rm -rf ~")} #`],
    "no figure": ["", ""],
  };
  for (const [what, [code, html]] of Object.entries(rejected)) assert.ok(!isSavedHighlight(`json\0${code}`, html), what);
  assert.ok(!isSavedHighlight("bash\0x", figure("x")), "another language");
});

test("only rules that set Shiki's variables on a token class count as saved styles", () => {
  assert.ok(isSavedCodeStyleRule(".nb-shiki-25qmca{--shiki-light:#24292e;--shiki-dark:#e1e4e8;--shiki-light-bg:#fff}"));
  assert.ok(isSavedCodeStyleRule(".nb-shiki-wvjl67{}"));
  assert.ok(isSavedCodeStyleRule(".nb-shiki-a1{--shiki-light-text-decoration:line-through}"));
  assert.ok(!isSavedCodeStyleRule(".nb-shiki-x,main,body{display:none}"), "a selector list");
  assert.ok(!isSavedCodeStyleRule(".nb-shiki-x{--shiki-light:url(https://example.com/t)}"), "a URL");
  assert.ok(!isSavedCodeStyleRule(".nb-shiki-x{color:red}"), "another property");
});

async function warningsFor(root: string, version: string) {
  clearCodeStyleRegistry();
  resetApiCodePreparationMetrics();
  const warnings: string[] = [];
  await prepareApiAssetFamily(root, family({ ...releaseN, info: { ...releaseN.info, version } }), (message) =>
    warnings.push(message),
  );
  return warnings;
}

function hugeStyles(original: string): string {
  const saved = JSON.parse(original.slice(original.indexOf("\n") + 1));
  saved.rules = [`.nb-shiki-x{--shiki-light:${"a".repeat(65_536)}}`];
  saved.entries = [["json\0x", figure("x"), Array(9000).fill(0)]];
  return JSON.stringify(saved);
}

test("a missing highlights file is silent, and an oversized or damaged one says why it's ignored", async () =>
  temporary(async (root) => {
    assert.deepEqual(await warningsFor(root, "first"), []);
    await pruneApiPageAssetCache(root);
    const file = savedFile(root);
    const original = await readFile(file, "utf8");
    await writeFile(file, original.slice(0, original.length >> 1));
    assert.deepEqual(await warningsFor(root, "damaged"), [
      "Saved code highlights are damaged, so API code is highlighted from scratch.",
    ]);
    for (const body of ["null", hugeStyles(original)]) {
      await writeFile(file, `${pageAssetDigest(body)}\n${body}`);
      assert.deepEqual(await warningsFor(root, `damaged ${body.length}`), [
        "Saved code highlights are damaged, so API code is highlighted from scratch.",
      ]);
    }
    await writeFile(file, original);
    await truncate(file, 65 * 1024 * 1024);
    assert.deepEqual(await warningsFor(root, "oversized"), [
      "Saved code highlights are over 64 MiB, so API code is highlighted from scratch.",
    ]);
  }));

test("highlighted code that wouldn't be trusted back isn't saved, so builds don't keep redoing it", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    clearCodeStyleRegistry();
    await prepareApiAssetFamily(root, family({ ...releaseN, info: { ...releaseN.info, version: "odd" } }));
    await highlightOnce("text\0shown", async () => ({ html: `<pre class="hidden">shown</pre>`, classes: [] }));
    await pruneApiPageAssetCache(root);
    const saved = await readFile(savedFile(root), "utf8");
    assert.ok(!saved.includes("hidden"));
    assert.deepEqual(await warningsFor(root, "after"), []);
  }));

test("a highlight read from the saved file moves to the end when a build uses it", async () =>
  temporary(async (root) => {
    await build(root, releaseN);
    clearCodeStyleRegistry();
    await prepareApiAssetFamily(root, family({ ...releaseN, info: { ...releaseN.info, version: "reuse" } }));
    const keys = () => savedHighlights().entries.map(([key]) => key);
    const first = keys()[0]!;
    await highlightOnce(first, async () => assert.fail("read from the file"));
    assert.equal(keys().at(-1), first);
  }));

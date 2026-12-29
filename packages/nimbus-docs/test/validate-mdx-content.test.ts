/**
 * Tests for `_internal/validate-mdx-content.ts` — the build-time scanner that
 * flags PascalCase MDX tags which are neither imported nor registered as
 * globals. Focus here is `stripCodeBlocks`: JSX-looking text inside code
 * spans / string literals must not false-positive.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  formatFailures,
  validateMdxContent,
} from "../src/_internal/validate-mdx-content.js";

async function scan(
  files: Record<string, string>,
  globals: string[] = [],
  extra: {
    useFiles?: boolean;
    extraFiles?: string[];
    skip?: (filePath: string) => boolean;
  } = {},
) {
  const dir = await mkdtemp(path.join(tmpdir(), "nimbus-validate-"));
  try {
    const written: string[] = [];
    for (const [name, body] of Object.entries(files)) {
      const full = path.join(dir, name);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, body, "utf8");
      written.push(full);
    }
    return await validateMdxContent({
      globals,
      contentDirs: extra.useFiles ? [] : [dir],
      ...(extra.useFiles ? { files: [...written, ...(extra.extraFiles ?? [])] } : {}),
      skip: extra.skip,
      projectRoot: dir,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const fm = "---\ntitle: T\ndescription: D\n---\n\n";

test("nested generics (<Name<…>>) are not flagged", async () => {
  // `Promise<Map<…>>` — `<Map<` is a TS generic (a `<` follows the name),
  // never a JSX tag. Handled by the tag finder, so it holds even when the
  // generic wraps across lines in inline code (where line-bounded stripping
  // can't reach it).
  const body =
    fm +
    "Response: `Promise<Map<string, {\nvalue: string | null,\nmetadata: string | null\n}>>`\n";
  const failures = await scan({ "a.mdx": body });
  assert.deepEqual(failures, []);
});

test("a stray/odd backtick does not cascade onto later inline code", async () => {
  const body =
    fm + "A lone ` backtick in prose.\n\nLater a `<Markdown>` mention in code.\n";
  const failures = await scan({ "stray.mdx": body });
  assert.deepEqual(failures, []);
});

test("PascalCase string literals inside JSX expressions are not flagged", async () => {
  // `"<IDP_UUID>"` is a string value inside a JSX expression, not a tag.
  const body =
    fm +
    '<CURL json={{ idp_id: "<IDP_UUID>", recipients: [{ id: "<ACCOUNT_ID>" }] }} />\n';
  const failures = await scan({ "b.mdx": body }, ["CURL"]);
  assert.deepEqual(failures, []);
});

test("genuinely unregistered component is still flagged", async () => {
  const body = fm + "<TotallyUnknownThing />\n";
  const failures = await scan({ "c.mdx": body });
  assert.equal(failures.length, 1);
  assert.equal(failures[0].tag, "TotallyUnknownThing");
});

describe("frontmatter, line endings, and source positions", () => {
  test("strips CRLF frontmatter and reports accurate line/column with Unicode", async () => {
    const body =
      "---\r\ntitle: \"Ignore <FrontmatterTag />\"\r\n---\r\n\r\n😀 <MissingTag />\r\n";
    const failures = await scan({ "crlf.mdx": body });
    assert.equal(failures.length, 1);
    assert.equal(failures[0].tag, "MissingTag");
    assert.equal(failures[0].line, 5);
    assert.equal(failures[0].column, 4);
  });

  test("handles frontmatter-only file without trailing newline", async () => {
    const body = "---\ntitle: <OnlyFrontmatter />\n---";
    const failures = await scan({ "only-fm.mdx": body });
    assert.deepEqual(failures, []);
  });
});

describe("imports and code/attribute exclusions", () => {
  test("recognizes default, named, aliased, and namespace imports", async () => {
    const body =
      fm +
      [
        'import "./side-effect.css";',
        'import Card from "./Card.astro";',
        'import { Aside, Tabs as TabGroup } from "./ui.js";',
        'import * as Icons from "./icons.js";',
        "",
        "<Card>",
        "  <Aside />",
        "  <TabGroup />",
        "  <Icons />",
        "  <Tabs />",
        "</Card>",
      ].join("\n");
    const failures = await scan({ "imports.mdx": body });
    assert.equal(failures.length, 1);
    assert.equal(failures[0].tag, "Tabs");
  });

  test("ignores PascalCase tags in backtick/tilde fences and quoted attributes", async () => {
    const body =
      fm +
      [
        "```tsx",
        "<FencedBacktick />",
        "```",
        "",
        "~~~mdx",
        "<FencedTilde />",
        "~~~",
        "",
        '<Type text="Promise<QueueSendResult>" note=\'<SingleQuoted />\' />',
      ].join("\n");
    const failures = await scan({ "fences.mdx": body }, ["Type"]);
    assert.deepEqual(failures, []);
  });
});

describe("file selection and failure formatting", () => {
  test("files mode skips non-mdx/missing files and honors skip filter", async () => {
    const failures = await scan(
      {
        "keep.mdx": fm + "<UnknownOne />",
        "ignored.mdx": fm + "<UnknownTwo />",
        "plain.md": fm + "<NotMdx />",
      },
      [],
      {
        useFiles: true,
        extraFiles: ["/nonexistent/missing.mdx"],
        skip: (filePath) => filePath.endsWith("ignored.mdx"),
      },
    );
    assert.equal(failures.length, 1);
    assert.equal(failures[0].filePath, "keep.mdx");
    assert.equal(failures[0].tag, "UnknownOne");
  });

  test("formatFailures formats singular/plural and Levenshtein hints", () => {
    const single = formatFailures([
      {
        filePath: "docs/intro.mdx",
        tag: "Asdie",
        line: 7,
        column: 1,
        hint: "Aside",
      },
    ]);
    assert.match(single, /Unknown MDX component tag:/);
    assert.match(single, /docs\/intro\.mdx:7:1 {2}<Asdie \/> {2}→ {2}Did you mean <Aside \/>\?/);

    const plural = formatFailures([
      { filePath: "a.mdx", tag: "One", line: 1, column: 1, hint: null },
      { filePath: "b.mdx", tag: "Two", line: 2, column: 3, hint: "Tab" },
    ]);
    assert.match(plural, /Unknown MDX component tags:/);
    assert.match(plural, /Register it in src\/components\.ts/);
    assert.match(plural, /Did you mean <Tab \/>\?/);
  });
});

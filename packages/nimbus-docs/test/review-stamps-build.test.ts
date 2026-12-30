import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build, type AstroIntegration } from "astro";
import { JSDOM } from "jsdom";
import nimbus from "../src/index.js";
import { configureReview, reviewState } from "../src/_internal/review/state.js";
import { runningNimbusVersion } from "../src/_internal/upgrades.js";
import { resolveStamp, reviewInBuild, stopReview } from "./fixtures/review.js";
import { TEST_TMP } from "./fixtures/temp-root.js";

const markdown = [
  "---",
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
  "```js",
  "const a = 1;",
  "```",
  "",
].join("\r\n");

const mdx = [
  "---",
  "title: Components",
  "---",
  "",
  'import Box from "../Box.astro";',
  'import Aside from "../Aside.astro";',
  "",
  "Intro with a [link](/guide/).",
  "",
  ":::note Legacy body on the opening line",
  ":::",
  "",
  "After the directive.",
  "",
  ':::tip[Careful]',
  "Inside the tip.",
  ":::",
  "",
  "<Box>",
  "",
  "Inside **the box**.",
  "",
  "</Box>",
  "",
  "Same.",
  "",
  "Same.",
  "",
].join("\n");

const expected: { page: "limits" | "components"; tag: string; text: string; source: string; occurrence?: number }[] = [
  { page: "limits", tag: "h1", text: "Limits", source: "# Limits" },
  { page: "limits", tag: "a", text: "the guide", source: "[the guide](/guide/)" },
  { page: "limits", tag: "em", text: "emphasis", source: "*emphasis*" },
  { page: "limits", tag: "code", text: "code", source: "`code`" },
  { page: "limits", tag: "li", text: "one", source: "- one" },
  { page: "limits", tag: "strong", text: "bold", source: "**bold**" },
  { page: "limits", tag: "th", text: "Left", source: "| Left " },
  { page: "limits", tag: "td", text: "b", source: "| b     |" },
  { page: "limits", tag: "p", text: "Same.", source: "Same.", occurrence: 0 },
  { page: "limits", tag: "p", text: "Same.", source: "Same.", occurrence: 1 },
  { page: "components", tag: "a", text: "link", source: "[link](/guide/)" },
  { page: "components", tag: "p", text: "Legacy body on the opening line", source: "Legacy body on the opening line" },
  { page: "components", tag: "p", text: "After the directive.", source: "After the directive." },
  { page: "components", tag: "p", text: "Inside the tip.", source: "Inside the tip." },
  { page: "components", tag: "p", text: "Inside the box.", source: "Inside **the box**." },
  { page: "components", tag: "p", text: "Same.", source: "Same.", occurrence: 0 },
  { page: "components", tag: "p", text: "Same.", source: "Same.", occurrence: 1 },
];

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

function offsetOf(source: string, needle: string, occurrence = 0): number {
  let at = -1;
  for (let i = 0; i <= occurrence; i++) at = source.indexOf(needle, at + 1);
  return at;
}

after(() => {
  stopReview();
});

async function fixture(): Promise<string> {
  const root = await realpath(await mkdtemp(path.join(TEST_TMP, "nimbus-review-build-")));
  await symlink(path.resolve(import.meta.dirname, "../node_modules"), path.join(root, "node_modules"), "dir");
  await mkdir(path.join(root, "src/pages"), { recursive: true });
  await writeFile(path.join(root, "src/Box.astro"), '<div class="box"><slot /></div>');
  await writeFile(
    path.join(root, "src/Aside.astro"),
    await readFile(path.resolve(import.meta.dirname, "../../nimbus-starter-source/src/components/ui/aside/Aside.astro"), "utf8"),
  );
  await writeFile(path.join(root, "src/cn.ts"), 'export const cn = (...args: unknown[]) => args.filter(Boolean).join(" ");');
  await writeFile(path.join(root, "src/Icon.astro"), '<svg aria-hidden="true" />');
  await writeFile(path.join(root, "src/pages/limits.md"), markdown);
  await writeFile(path.join(root, "src/pages/components.mdx"), mdx);
  await writeFile(path.join(root, "nimbus.json"), `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`);
  return root;
}

async function buildFixture(root: string, optimize: boolean, extra: AstroIntegration[] = []): Promise<void> {
  await build({
    root: pathToFileURL(`${root}/`),
    base: "/docs",
    outDir: "./dist",
    cacheDir: path.join(root, ".astro"),
    build: { server: path.join(root, ".server"), format: "file" },
    integrations: [
      nimbus(
        { site: "https://example.test", title: "Review", description: "Fixture", locale: "en", search: false },
        { admonitions: { contentDirs: ["src"] }, validateMdx: false, sitemap: false, mdx: { optimize } },
      ),
      ...extra,
    ],
    vite: {
      cacheDir: path.join(root, ".vite"),
      resolve: {
        alias: {
          "@/lib/cn": path.join(root, "src/cn.ts"),
          "@/components/ui/aside": path.join(root, "src/Aside.astro"),
          "@cloudflare/nimbus-docs/components/Icon.astro": path.join(root, "src/Icon.astro"),
        },
      },
    },
    logLevel: "silent",
  });
}

test("a build never stamps pages, even after review mode ran in the same process", async () => {
  const root = await fixture();
  try {
    configureReview(root, (file) => file.startsWith(path.join(root, "src/pages") + path.sep));
    reviewState().active = true;
    await buildFixture(root, true);
    for (const page of ["limits", "components"]) {
      const html = await readFile(path.join(root, `dist/${page}.html`), "utf8");
      assert.ok(!html.includes("data-nbr"), `${page}: no review attributes`);
    }
    assert.equal(reviewState().active, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

for (const optimize of [true, false]) {
  test(`pages rendered in review mode carry stamps that resolve to the exact source (MDX optimize ${optimize})`, async () => {
    const root = await fixture();
    try {
      configureReview(root, (file) => file.startsWith(path.join(root, "src/pages") + path.sep));
      await buildFixture(root, optimize, [reviewInBuild()]);

      const sources = { limits: markdown, components: mdx };
      const documents = Object.fromEntries(
        await Promise.all(
          (["limits", "components"] as const).map(async (page) => [
            page,
            new JSDOM(await readFile(path.join(root, `dist/${page}.html`), "utf8")).window.document,
          ]),
        ),
      ) as Record<"limits" | "components", Document>;

      for (const page of ["limits", "components"] as const) {
        const document = documents[page];
        assert.ok(document.querySelector('a[href="/docs/guide/"]'), `${page}: the link was rewritten`);
        assert.equal(document.querySelector("pre[data-nbr], pre [data-nbr]"), null);
        for (const element of document.querySelectorAll("[data-nbr]")) {
          const result = resolveStamp(element.getAttribute("data-nbr")!);
          assert.equal(result.status, "ok", `${page}: <${element.tagName.toLowerCase()}> "${element.textContent}" → ${result.status}`);
        }
      }

      for (const want of expected) {
        const document = documents[want.page];
        const candidates = [...document.querySelectorAll(`${want.tag}[data-nbr]`)].filter(
          (element) => normalize(element.textContent ?? "") === want.text,
        );
        const element = candidates[want.occurrence ?? 0];
        assert.ok(element, `${want.page}: no stamped <${want.tag}> "${want.text}"`);
        const result = resolveStamp(element.getAttribute("data-nbr")!);
        assert.equal(result.status, "ok");
        if (result.status !== "ok") continue;
        assert.equal(result.source, want.source, `${want.page}: <${want.tag}> "${want.text}"`);
        assert.equal(result.start, offsetOf(sources[want.page], want.source, want.occurrence), `${want.page}: <${want.tag}> "${want.text}" offset`);
        assert.ok(result.file.endsWith(want.page === "limits" ? "limits.md" : "components.mdx"));
      }
    } finally {
      stopReview();
      await rm(root, { recursive: true, force: true });
    }
  });
}

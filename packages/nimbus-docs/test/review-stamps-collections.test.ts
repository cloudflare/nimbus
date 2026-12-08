import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "astro";
import { JSDOM } from "jsdom";
import nimbus from "../src/index.ts";
import { configureReview } from "../src/_internal/review/state.ts";
import { runningNimbusVersion } from "../src/_internal/upgrades.ts";
import { resolveStamp, reviewInBuild, stopReview } from "./fixtures/review.ts";
import { TEST_TMP } from "./fixtures/temp-root.js";

const moduleUrl = (relative: string) =>
  JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, relative)).href);

const GUIDE = `---
title: Guide
---

See [create](api.ref:api:create) first.

Same.

Same.
`;

const REFERENCE = `---
title: Same.
---


Read [list](api.ref:api:list) here.

Same.

Same.
`;

const SHARED = `---
title: Shared
---

Shared paragraph.
`;

after(() => {
  stopReview();
});

for (const optimize of [true, false]) {
  test(`collection pages, citations and a shared partial resolve to their exact source (MDX optimize ${optimize})`, async () => {
    const root = await realpath(await mkdtemp(path.join(TEST_TMP, "nimbus-review-collections-")));
    try {
      const write = async (relative: string, contents: string) => {
        await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
        await writeFile(path.join(root, relative), contents, "utf8");
      };
      await write("nimbus.json", `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`);
      await symlink(path.resolve(import.meta.dirname, "../node_modules"), path.join(root, "node_modules"), "dir");
      const spec = path.resolve(import.meta.dirname, "fixtures/api/smallco.yaml");
      const api = [{ collection: "api", versions: [{ version: "v2", default: true, spec }] }];
      await write(
        "src/content.config.ts",
        `import { defineCollection } from "astro:content";
import { apiCollection, docsCollection, partialsCollection } from ${moduleUrl("../src/content.ts")};
export const collections = {
  docs: defineCollection(docsCollection()),
  partials: defineCollection(partialsCollection()),
  api: defineCollection(apiCollection(${JSON.stringify(api[0])})),
};`,
      );
      await write("src/content/docs/guide.mdx", GUIDE);
      await write("src/content/docs/reference.md", REFERENCE);
      await write("src/content/partials/shared.mdx", SHARED);
      const page = (entry: string) => `---
export const prerender = true;
import { getEntry, render } from "astro:content";
const { Content } = await render(await getEntry("docs", "${entry}"));
const { Content: Shared } = await render(await getEntry("partials", "shared"));
---
<main><Content /><Shared /></main>`;
      await write("src/pages/view-guide.astro", page("guide"));
      await write("src/pages/view-reference.astro", page("reference"));
      const content = path.join(root, "src/content");
      configureReview(root, (file) => file.startsWith(content + path.sep));
      await build({
        root: pathToFileURL(`${root}/`),
        cacheDir: path.join(root, ".astro"),
        outDir: "./dist",
        base: "/docs",
        build: { server: path.join(root, ".server"), client: path.join(root, "dist"), format: "file" },
        vite: { cacheDir: path.join(root, ".vite") },
        logLevel: "silent",
        integrations: [
          nimbus(
            { site: "https://example.test", title: "Test", description: "Test", search: false, api },
            { admonitions: false, sitemap: false, validateMdx: false, mdx: { optimize } },
          ),
          reviewInBuild(),
        ],
      });

      const files = { guide: GUIDE, reference: REFERENCE };
      const sharedStarts = new Set<number>();
      for (const name of ["guide", "reference"] as const) {
        const document = new JSDOM(await readFile(path.join(root, `dist/view-${name}.html`), "utf8")).window.document;
        const resolve = (element: Element) => resolveStamp(element.getAttribute("data-nbr")!);
        const stamped = [...document.querySelectorAll("[data-nbr]")];
        for (const element of stamped) assert.equal(resolve(element).status, "ok", `${name}: "${element.textContent}"`);
        const link = document.querySelector("a[data-nbr]");
        assert.ok(link?.getAttribute("href")?.startsWith("/docs/"), `${name}: the citation was rewritten`);
        const linkResult = resolve(link!) as { source: string; start: number };
        const citation = name === "guide" ? "[create](api.ref:api:create)" : "[list](api.ref:api:list)";
        assert.equal(linkResult.source, citation, `${name}: the citation's own source`);
        assert.equal(linkResult.start, files[name].indexOf(citation), `${name}: the citation's offset`);
        const sames = stamped.filter((element) => element.tagName === "P" && element.textContent === "Same.");
        assert.equal(sames.length, 2);
        const starts = sames.map((element) => (resolve(element) as { start: number; file: string }));
        assert.deepEqual(
          starts.map((result) => result.start),
          [files[name].indexOf("Same.", files[name].indexOf("\n---", 3) + 4), files[name].lastIndexOf("Same.")],
          name,
        );
        assert.ok(starts.every((result) => result.file.endsWith(name === "guide" ? "guide.mdx" : "reference.md")));
        const shared = stamped.find((element) => element.textContent === "Shared paragraph.")!;
        const sharedResult = resolve(shared) as { start: number; file: string; source: string };
        assert.ok(sharedResult.file.endsWith("partials/shared.mdx"));
        assert.equal(sharedResult.source, "Shared paragraph.");
        sharedStarts.add(sharedResult.start);
      }
      assert.deepEqual([...sharedStarts], [SHARED.indexOf("Shared paragraph.")]);
    } finally {
      stopReview();
      await rm(root, { recursive: true, force: true });
    }
  });
}

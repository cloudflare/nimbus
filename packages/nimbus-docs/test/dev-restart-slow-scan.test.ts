// A route change restarts `astro dev` even when Vite's first scan of the
// project is slow. Can't fail on macOS, where Vite watches whole folders.

import "./fixtures/slow-root-scan.ts";

import { rename } from "node:fs/promises";
import { test } from "node:test";

import { moduleUrl, withDevSite } from "./fixtures/dev-site.ts";

test("dev restarts on a route change when the first scan is slow", { timeout: 240_000 }, async () => {
  const files = {
    "src/content.config.ts": `import { defineCollection } from "astro:content";
import { docsCollection } from ${moduleUrl("content.ts")};
export const collections = {
  docs: defineCollection(docsCollection()),
  sdk: defineCollection(docsCollection({ base: "sdk" })),
};`,
    "src/content/docs/index.mdx": "---\ntitle: Home\n---\nHome.\n",
    "src/content/sdk/setup.mdx": "---\ntitle: Setup\n---\nSet it up.\n",
    "src/pages/sdk/[...slug].astro": `---
import { getCollectionPage, getCollectionStaticPaths } from "@cloudflare/nimbus-docs/runtime";
export const getStaticPaths = getCollectionStaticPaths("sdk");
const page = await getCollectionPage(Astro);
if (page instanceof Response) return page;
---
<html><body><main>sdk:{page.entry.id}</main></body></html>
`,
  };
  await withDevSite(files, {}, async ({ file, serves, restarted, mark }) => {
    await serves("/sdk/setup/", "sdk:setup");
    const start = mark();
    await rename(file("src/pages/sdk"), file("src/pages/kit"));
    await restarted(start);
    await serves("/kit/setup/", "sdk:setup");
  });
});

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

import { build } from "astro";

import nimbus from "../src/index.ts";
import { runningNimbusVersion } from "../src/_internal/upgrades.ts";
import { TEST_TMP } from "./fixtures/temp-root.js";

const roots: string[] = [];
after(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 10 })));
});

const SRC_DIR = path.resolve(import.meta.dirname, "../src");
const STARTER_SRC = path.resolve(import.meta.dirname, "../../nimbus-starter-source/src");
const fixture = (name: string) => path.resolve(import.meta.dirname, "fixtures/api/guide-components", name);

const DOCS_PAGE = `---
import { getDocsPage, getDocsStaticPaths } from "@cloudflare/nimbus-docs/runtime";
import ApiExample from "@/components/ui/api-example/ApiExample.astro";
import ApiFields from "@/components/ui/api-fields/ApiFields.astro";
import ApiOperations from "@/components/ui/api-operations/ApiOperations.astro";
export const prerender = true;
export const getStaticPaths = getDocsStaticPaths;
const page = await getDocsPage(Astro);
if (page instanceof Response) return page;
const { Content } = page;
---
<main><Content components={{ ApiExample, ApiFields, ApiOperations }} /></main>`;

const API_PAGE = `---
import { getApiRoute, getApiStaticPaths } from "@cloudflare/nimbus-docs/runtime";
export const prerender = true;
export const getStaticPaths = getApiStaticPaths("api");
const result = await getApiRoute(Astro);
if (result instanceof Response) return result;
---
<p>{result.page.title}</p>`;

const guide = (body: string) => `---\ntitle: Guide\n---\n\n${body}\n`;

async function buildSite(pages: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(TEST_TMP, "nimbus-coordinate-components-"));
  roots.push(root);
  const write = async (relative: string, contents: string) => {
    await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await writeFile(path.join(root, relative), contents, "utf8");
  };
  await symlink(
    path.resolve(import.meta.dirname, "../node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await write("nimbus.json", `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`);
  await write(
    "src/content.config.ts",
    `import { defineCollection } from "astro:content";
import { apiCollection, docsCollection } from "@cloudflare/nimbus-docs/content";
export const collections = {
  docs: defineCollection(docsCollection()),
  api: defineCollection(apiCollection()),
};`,
  );
  for (const [name, body] of Object.entries(pages)) await write(`src/content/docs/${name}.mdx`, guide(body));
  await write("src/pages/api/[...slug].astro", API_PAGE);
  await write("src/pages/[...slug].astro", DOCS_PAGE);

  await build({
    root: pathToFileURL(`${root}${path.sep}`),
    cacheDir: path.join(root, ".astro"),
    outDir: "./dist",
    vite: {
      cacheDir: path.join(root, ".vite"),
      resolve: {
        alias: [
          { find: /^@cloudflare\/nimbus-docs$/, replacement: path.join(SRC_DIR, "index.ts") },
          { find: /^@cloudflare\/nimbus-docs\//, replacement: `${SRC_DIR}/` },
          { find: /^@\//, replacement: `${STARTER_SRC}/` },
        ],
      },
    },
    logLevel: "silent",
    integrations: [
      nimbus(
        {
          site: "https://example.test",
          title: "Test",
          description: "Test",
          search: false,
          api: [
            {
              collection: "api",
              versions: [
                { version: "v2", default: true, spec: fixture("v2.yaml") },
                { version: "v1", spec: fixture("v1.yaml") },
              ],
            },
          ],
        },
        { admonitions: false, sitemap: false, validateMdx: false },
      ),
    ],
  });
  return path.join(root, "dist");
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the three components render reference data into a prerendered guide", async () => {
  const dist = await buildSite({
    example: '<ApiExample coordinate="api:getForecast" response={["location.name"]} />',
    named: '<ApiExample coordinate="api:createSubscription" example="weekly" response={["id"]} />',
    deprecated: '<ApiExample coordinate="api:ping" response={false} />',
    fields: '<ApiFields coordinate="api:getForecast.query" />',
    older: '<ApiFields coordinate="api@v1:getForecast.query" />',
    operations: '<ApiOperations coordinates={["api:getForecast", "api:zones.list", "api:ping"]} />',
  });
  const page = (name: string) => readFile(path.join(dist, name, "index.html"), "utf8");

  const example = await page("example");
  assert.match(example, /<a href="\/api\/[^"]*"[^>]*>\s*<span[^>]*>Get a forecast<\/span>/);
  assert.doesNotMatch(text(example), /Deprecated/);
  assert.match(text(example), /print\s*\(\s*1\s*\)/);
  assert.match(text(example), /200 response/);
  assert.match(text(example), /"location"/);
  assert.doesNotMatch(text(example), /"days"/);
  assert.doesNotMatch(example, /<div[^>]*\sdata-nb-ax-peek/);

  const namedHtml = await page("named");
  for (const lang of ["bash", "typescript", "python"]) {
    assert.match(namedHtml, new RegExp(`<pre[^>]*data-nb-lang="${lang}"[^>]*>.*<span style="--shiki-light:`));
  }
  const named = text(namedHtml);
  assert.match(named, /"week"/);
  assert.doesNotMatch(named, /"day"|"active"/);
  assert.match(named, /"id"\s*:\s*42/);

  const deprecated = await page("deprecated");
  assert.match(deprecated, /<span class="[^"]*nb-ax-deprecated[^"]*"[^>]*>Ping<\/span>/);
  assert.match(text(deprecated), /Deprecated/);
  assert.doesNotMatch(text(deprecated), /\d{3} response/);

  const fields = await page("fields");
  const rows = [...fields.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => text(row[1]!).trim());
  assert.equal(rows.length, 4);
  assert.match(rows[1]!, /^latitude number, required /);
  assert.match(rows[2]!, /^units string, deprecated /);
  assert.match(fields, /<a href="\/api\/[^"#]*#[^"]*latitude"[^>]*><code[^>]*>latitude<\/code><\/a>/);

  const older = await page("older");
  assert.match(older, /<a href="\/api\/[^"]*v1[^"]*"[^>]*><code[^>]*>lat<\/code><\/a>/);
  assert.doesNotMatch(text(older), /latitude/);

  const operations = await page("operations");
  const links = [...operations.matchAll(/<a href="([^"]+)"[^>]*data-slot="api-operation-row"/g)].map((link) => link[1]);
  assert.equal(new Set(links).size, 3);
  for (const href of links) assert.match(await readFile(path.join(dist, href!, "index.html"), "utf8"), /<p>(Get a forecast|List zones|Ping)<\/p>/);
  assert.match(text(operations), /Get a forecast .*List zones .*Ping/);
});

test("a guide that names a field the operation lacks fails the build", async () => {
  await assert.rejects(
    buildSite({ broken: '<ApiFields coordinate="api:getForecast.query" fields={["latitud"]} />' }),
    /getForecast\.query has no field "latitud"\. Did you mean "latitude"\?/,
  );
});

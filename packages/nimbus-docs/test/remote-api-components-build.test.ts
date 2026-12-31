import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";

import { build } from "astro";

import nimbus from "../src/index.ts";
import { trustRemoteRecord } from "../src/_internal/api/remote-record-trust.ts";
import { runningNimbusVersion } from "../src/_internal/upgrades.ts";
import { TEST_TMP } from "./fixtures/temp-root.js";

const roots: string[] = [];
const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 10 })));
});

const SRC_DIR = path.resolve(import.meta.dirname, "../src");
const STARTER_SRC = path.resolve(import.meta.dirname, "../../nimbus-starter-source/src");
const fixture = (name: string) => path.resolve(import.meta.dirname, "fixtures/api/guide-components", name);
const API = "https://api.example.test";

const DOCS_PAGE = `---
import { getDocsPage, getDocsStaticPaths } from "@cloudflare/nimbus-docs/runtime";
import ApiExample from "@/components/ui/api-example/ApiExample.astro";
import ApiFields from "@/components/ui/api-fields/ApiFields.astro";
import ApiOperations from "@/components/ui/api-operations/ApiOperations.astro";
import Render from "../components/Render.astro";
export const prerender = true;
export const getStaticPaths = getDocsStaticPaths;
const page = await getDocsPage(Astro);
if (page instanceof Response) return page;
const { Content } = page;
---
<main><Content components={{ ApiExample, ApiFields, ApiOperations, Render }} /></main>`;

const RENDER = `---
import { getEntry, render } from "astro:content";
import ApiOperations from "@/components/ui/api-operations/ApiOperations.astro";
const { Content } = await render(await getEntry("partials", Astro.props.file));
---
<Content components={{ ApiOperations }} />`;

const API_PAGE = `---
import { getApiRoute, getApiStaticPaths } from "@cloudflare/nimbus-docs/runtime";
export const prerender = true;
export const getStaticPaths = getApiStaticPaths("api");
const result = await getApiRoute(Astro);
if (result instanceof Response) return result;
---
<p>{result.page.title}</p>`;

async function site(prefix: string, files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(TEST_TMP, prefix));
  roots.push(root);
  await symlink(
    path.resolve(import.meta.dirname, "../node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  files["nimbus.json"] = `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`;
  for (const [relative, contents] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await writeFile(path.join(root, relative), contents, "utf8");
  }
  return root;
}

async function astroBuild(root: string, config: Parameters<typeof nimbus>[0], logs?: string[], incremental = false) {
  const writes = [process.stdout, process.stderr].map((stream) => {
    const write = stream.write;
    if (logs) stream.write = ((chunk: unknown, ...rest: unknown[]) => (logs.push(String(chunk)), write.call(stream, chunk as string, ...(rest as []))));
    return () => void (stream.write = write);
  });
  try {
    await runBuild(root, config, incremental);
  } finally {
    for (const restore of writes) restore();
  }
  return path.join(root, "dist");
}

async function runBuild(root: string, config: Parameters<typeof nimbus>[0], incremental: boolean) {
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
    logLevel: incremental ? "info" : "warn",
    experimental: { incrementalBuild: incremental },
    integrations: [nimbus(config, { admonitions: false, sitemap: false, validateMdx: false })],
  });
}

/** The API site's build output, served at `API` by a stubbed fetch. */
let apiDist: string;
const fetched: string[] = [];
let respond: ((url: string) => Response | undefined) | undefined;

async function apiSite(v2: string): Promise<string> {
  const root = await site("nimbus-remote-api-", {
    "src/content.config.ts": `import { defineCollection } from "astro:content";
import { apiCollection } from "@cloudflare/nimbus-docs/content";
export const collections = { api: defineCollection(apiCollection()) };`,
    "src/pages/api/[...slug].astro": API_PAGE,
    "v2.yaml": v2,
  });
  return astroBuild(root, {
    site: "https://api.example.test",
    title: "API",
    description: "API",
    search: false,
    api: [
      {
        collection: "api",
        versions: [
          { version: "v2", default: true, spec: path.join(root, "v2.yaml") },
          { version: "v1", spec: fixture("v1.yaml") },
        ],
      },
    ],
  });
}

before(async () => {
  apiDist = await apiSite(await readFile(fixture("v2.yaml"), "utf8"));
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(`${API}/`)) return new Response(null, { status: 204 });
    fetched.push(url);
    const custom = respond?.(url);
    if (custom) return custom;
    try {
      return new Response(await readFile(path.join(apiDist, new URL(url).pathname)));
    } catch {
      return new Response("not found", { status: 404 });
    }
  }) as typeof fetch;
});

async function guide(pages: Record<string, string>, logs?: string[], versions: string[] | null = ["v1"], incremental = false) {
  const files: Record<string, string> = {
    "src/content.config.ts": `import { defineCollection } from "astro:content";
import { docsCollection, partialsCollection } from "@cloudflare/nimbus-docs/content";
export const collections = { docs: defineCollection(docsCollection()), partials: defineCollection(partialsCollection()) };`,
    "src/pages/[...slug].astro": DOCS_PAGE,
    "src/components/Render.astro": RENDER,
    "src/content/partials/ping.mdx": '<ApiOperations coordinates={["api:ping"]} />\n',
  };
  for (const [name, body] of Object.entries(pages)) files[`src/content/docs/${name}.mdx`] = `---\ntitle: Guide\n---\n\n${body}\n`;
  const root = await site("nimbus-remote-guide-", files);
  const build = () =>
    astroBuild(
      root,
      {
        site: "https://docs.example.test",
        title: "Guide",
        description: "Guide",
        search: false,
        apiReferences: [
          { collection: "api", manifest: `${API}/nimbus-api/coordinates.json`, origin: API, ...(versions ? { versions } : {}) },
        ],
      },
      logs,
      incremental,
    );
  return { root, dist: await build(), build };
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("a static API site publishes the page data its operations render from", async () => {
  const manifest = JSON.parse(await readFile(path.join(apiDist, "nimbus-api/coordinates.json"), "utf8"));
  for (const version of manifest.collections.api.versions) {
    assert.match(version.pages, /^\.\.\/_nimbus\/pages\/index-[a-f0-9]{64}\.json$/);
    const index = JSON.parse(await readFile(path.join(apiDist, "nimbus-api", version.pages), "utf8"));
    assert.equal(index.revision, 1);
    assert.ok(index.rows.some((row: { id: string }) => row.id === "getForecast"));
  }
});

test("publishPages: false publishes coordinates without page data", async () => {
  const root = await site("nimbus-remote-api-private-", {
    "src/content.config.ts": `import { defineCollection } from "astro:content";
import { apiCollection } from "@cloudflare/nimbus-docs/content";
export const collections = { api: defineCollection(apiCollection()) };`,
    "src/pages/api/[...slug].astro": API_PAGE,
  });
  const dist = await astroBuild(root, {
    site: "https://api.example.test",
    title: "API",
    description: "API",
    search: false,
    api: [{ collection: "api", spec: fixture("v2.yaml"), publishPages: false }],
  });
  const manifest = JSON.parse(await readFile(path.join(dist, "nimbus-api/coordinates.json"), "utf8"));
  assert.equal(manifest.collections.api.versions.length, 1);
  assert.equal(manifest.collections.api.versions[0].pages, undefined);
  await assert.rejects(readFile(path.join(dist, "_nimbus/pages", "x")), /ENOENT/);
});

test("the components render another site's operations, linking to that site", async () => {
  const { dist, build } = await guide({
    example: '<ApiExample coordinate="api:getForecast" response={["location.name"]} />',
    fields: '<ApiFields coordinate="api:getForecast.query" />',
    older: '<ApiFields coordinate="api@v1:getForecast.query" />',
    operations: '<ApiOperations coordinates={["api:getForecast", "api:zones.list", "api:ping"]} />',
  });
  const page = (name: string) => readFile(path.join(dist, name, "index.html"), "utf8");

  const example = await page("example");
  assert.match(example, new RegExp(`<a href="${API}/api/[^"]*"[^>]*>\\s*<span[^>]*>Get a forecast</span>`));
  assert.match(text(example), /200 response/);
  assert.match(text(example), /"location"/);
  assert.doesNotMatch(text(example), /"days"/);

  const fields = await page("fields");
  const rows = [...fields.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => text(row[1]!).trim());
  assert.equal(rows.length, 4);
  assert.match(rows[1]!, /^latitude number, required /);
  assert.match(fields, new RegExp(`<a href="${API}/api/[^"#]*#[^"]*latitude"`));
  assert.match(await page("older"), /<code[^>]*>lat<\/code>/);

  const links = [...(await page("operations")).matchAll(/<a href="([^"]+)"[^>]*data-slot="api-operation-row"/g)].map((m) => m[1]!);
  assert.equal(links.length, 3);
  for (const href of links) {
    assert.ok(href.startsWith(`${API}/api/`), href);
    await readFile(path.join(apiDist, new URL(href).pathname, "index.html"));
  }

  fetched.length = 0;
  await build();
  assert.deepEqual(fetched, [`${API}/nimbus-api/coordinates.json`]);
});

test("incremental build: the API site's redeploy rebuilds only the pages showing what changed", async () => {
  const live = apiDist;
  const spec = await readFile(fixture("v2.yaml"), "utf8");
  const logs: string[] = [];
  const { dist, build } = await guide(
    { forecast: '<ApiOperations coordinates={["api:getForecast"]} />', plain: "Nothing.", shared: '<Render file="ping" />' },
    logs,
    ["v1"],
    true,
  );
  const rebuilt = async () => {
    logs.length = 0;
    await build();
    const lines = logs.join("").replace(/\x1b\[[0-9;]*m/g, "").split("\n");
    return ["forecast", "plain", "shared"].filter((name) => {
      const line = lines.find((entry) => entry.includes(`\u251c\u2500 /${name}/index.html `));
      assert.ok(line, `${name} appears in the build log`);
      return !/\((cached|restored)\)/.test(line);
    });
  };
  try {
    const unrelated = spec.replace("summary: List zones", "summary: List every zone");
    assert.notEqual(unrelated, spec);
    apiDist = await apiSite(unrelated);
    assert.deepEqual(await rebuilt(), []);

    const forecast = unrelated.replace("summary: Get a forecast", "summary: Read a forecast");
    apiDist = await apiSite(forecast);
    assert.deepEqual(await rebuilt(), ["forecast"]);
    assert.match(await readFile(path.join(dist, "forecast/index.html"), "utf8"), /Read a forecast/);

    const ping = forecast.replace(/(operationId: ping\n\s+summary: ).*/, "$1Ping again");
    assert.notEqual(ping, forecast);
    apiDist = await apiSite(ping);
    assert.deepEqual(await rebuilt(), ["forecast", "plain", "shared"]);
    assert.match(await readFile(path.join(dist, "shared/index.html"), "utf8"), /Ping again/);
  } finally {
    apiDist = live;
  }
});

test("a redeploy of the API site during the build reads its references again", async () => {
  const live = await readFile(path.join(apiDist, "nimbus-api/coordinates.json"), "utf8");
  const gone = `index-${"0".repeat(64)}.json`;
  let served = 0;
  respond = (url) => {
    if (url !== `${API}/nimbus-api/coordinates.json` || served++ > 0) return undefined;
    return new Response(live.replace(/index-[a-f0-9]{64}\.json/g, gone));
  };
  try {
    const logs: string[] = [];
    const { dist } = await guide({ fields: '<ApiFields coordinate="api:getForecast.query" />' }, logs);
    assert.match(await readFile(path.join(dist, "fields/index.html"), "utf8"), /latitude/);
    assert.ok(logs.some((line) => /changed during this build/.test(line)), logs.join("\n"));
  } finally {
    respond = undefined;
  }
});

test("an API site that can't be read fails the build, naming the page", async () => {
  respond = (url) => (url.includes("/_nimbus/pages/") ? new Response("down", { status: 503 }) : undefined);
  try {
    await assert.rejects(
      guide({ broken: '<ApiFields coordinate="api:getForecast.query" />' }),
      /HTTP 503[\s\S]*Used in .*broken\.mdx/,
    );
  } finally {
    respond = undefined;
  }
});

test("a version the site doesn't read says how to read it", async () => {
  await assert.rejects(
    guide({ older: '<ApiFields coordinate="api@v1:getForecast.query" />' }, undefined, null),
    /doesn't read version "v1" of the API reference "api"\. Add "v1" to its `apiReferences\[\]\.versions`/,
  );
});

test("another site's records render only safe HTML and links", async () => {
  const record = (await trustRemoteRecord({
    title: "Op",
    href: "javascript:alert(1)",
    description: "Hi <script>alert(1)</script> [x](javascript:alert(1)) [y](/ok)",
    descriptionHtml: "<script>alert(1)</script>",
    summaryHtml: "<img src=x onerror=alert(1)>",
    example: { value: "<b>kept as data</b>" },
    nested: [{ docsUrl: "data:text/html,x", url: "https://ok.example/a" }],
  })) as Record<string, any>;
  assert.equal(record.href, "#");
  assert.equal(record.summaryHtml, undefined);
  assert.doesNotMatch(record.descriptionHtml, /<script|javascript:/);
  assert.match(record.descriptionHtml, /href="\/ok"/);
  assert.equal(record.example.value, "<b>kept as data</b>");
  assert.equal(record.nested[0].docsUrl, "#");
  assert.equal(record.nested[0].url, "https://ok.example/a");
});

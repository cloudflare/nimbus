// Astro's experimental incremental build with data Nimbus gathers from the
// whole site or from another one (headings, API references): a change to it
// rebuilds the pages that show it and no others.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";

import { coordinateDocumentHash } from "../src/_internal/api/coordinate-document.ts";
import { agentSites, srcModule, type AgentSiteOptions } from "./fixtures/agent-site.js";

const sites = agentSites();
after(() => sites.cleanup());

const INCREMENTAL = { experimental: { incrementalBuild: true }, logLevel: "info" as const, base: "/" };

const page = (title: string, body: string) => `---\ntitle: ${title}\n---\n${body}\n`;

const FILES = {
  "src/content.config.ts": `import { defineCollection } from "astro:content";
import { docsCollection, partialsCollection } from ${srcModule("content.ts")};
export const collections = { docs: defineCollection(docsCollection()), partials: defineCollection(partialsCollection()) };
`,
  "src/components/Render.astro": `---
import { getEntry, render } from "astro:content";
const { Content } = await render(await getEntry("partials", Astro.props.file));
---
<Content components={Astro.props.components} />
`,
  "src/components/ApiExample.astro": `---
import { getApiCoordinate } from ${srcModule("runtime.ts")};
const { operation } = await getApiCoordinate(Astro, Astro.props.coordinate);
---
<b>{operation.title}</b>
`,
  "src/pages/[...slug].astro": `---
import { getDocsStaticPaths, getDocsPageProps } from ${srcModule("runtime.ts")};
import Render from "../components/Render.astro";
import ApiExample from "../components/ApiExample.astro";
export const prerender = true;
export const getStaticPaths = getDocsStaticPaths;
const { Content, headings } = await getDocsPageProps(Astro);
---
<html><body><nav>{headings.map((heading) => heading.text).join(" | ")}</nav><main><Content components={{ Render, ApiExample }} /></main></body></html>
`,
};

/** The pages a build rendered, sorted; the others were reused. */
function rendered(logs: string, pages: string[]): string[] {
  const lines = logs.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
  return pages.filter((name) => {
    const line = lines.find((entry) => entry.includes(`\u251c\u2500 /${name}/index.html `));
    assert.ok(line, `${name} appears in the build log`);
    return !/\((cached|restored)\)/.test(line);
  });
}

async function site(content: Record<string, string>, options: AgentSiteOptions = {}) {
  const pages = Object.keys(content).flatMap((file) => /^src\/content\/docs\/(.+)\.mdx$/.exec(file)?.[1] ?? []).sort();
  const settings = { ...INCREMENTAL, ...options };
  const first = await sites.buildSite({ ...FILES, ...content }, settings);
  assert.deepEqual(rendered(first.logs, pages), pages, "a cold build renders every page");
  return {
    rebuild: async (changes: Record<string, string>) =>
      rendered((await sites.buildSite(changes, { ...settings, root: first.root })).logs, pages),
    html: (name: string) => readFile(path.join(first.root, "dist", name, "index.html"), "utf8"),
  };
}

test("incremental build: a heading edit rebuilds only the pages that list it", { timeout: 240_000 }, async () => {
  const { rebuild, html } = await site({
    "src/content/docs/own.mdx": page("Own", "## First"),
    "src/content/docs/shared.mdx": page("Shared", '<Render file="snippet" />'),
    "src/content/docs/other.mdx": page("Other", "## Untouched"),
    "src/content/partials/snippet.mdx": "## In a partial\n",
  });
  assert.match(await html("shared"), /<nav>In a partial<\/nav>/);

  assert.deepEqual(await rebuild({ "src/content/docs/own.mdx": page("Own", "## First\n\n## Second") }), ["own"]);
  assert.match(await html("own"), /<nav>First \| Second<\/nav>/);

  assert.deepEqual(await rebuild({ "src/content/partials/snippet.mdx": "## Renamed\n" }), ["shared"]);
  assert.match(await html("shared"), /<nav>Renamed<\/nav>/);

  assert.deepEqual(await rebuild({}), []);
});

const zones = (slugs: Record<string, string>) => {
  const document = JSON.stringify({ version: 3, pages: Object.entries(slugs).map(([coordinate, slug]) => [slug, coordinate, {}]) });
  const version = { version: null, file: "coordinates/zones.json", hash: coordinateDocumentHash(document), path: "/zones", query: "" };
  return {
    "vendor/coordinates.json": JSON.stringify({ version: 3, collections: { zones: { defaultVersion: null, versions: [version] } } }),
    "vendor/coordinates/zones.json": document,
  };
};

test("incremental build: another site's API change rebuilds only the pages citing what moved", { timeout: 240_000 }, async () => {
  const { rebuild, html } = await site(
    {
      "src/content/docs/cites.mdx": page("Cites", "[create](api.ref:zones:createZone)"),
      "src/content/docs/shared.mdx": page("Shared", '<Render file="snippet" />'),
      "src/content/docs/plain.mdx": page("Plain", "Nothing."),
      "src/content/partials/snippet.mdx": "[delete](api.ref:zones:deleteZone)\n",
      ...zones({ createZone: "create", deleteZone: "delete", listZones: "list" }),
    },
    { apiReferences: [{ collection: "zones", manifest: "vendor/coordinates.json" }] },
  );

  assert.deepEqual(await rebuild(zones({ createZone: "create", deleteZone: "delete", listZones: "all" })), []);

  assert.deepEqual(await rebuild(zones({ createZone: "add", deleteZone: "delete", listZones: "all" })), ["cites"]);
  assert.match(await html("cites"), /href="\/zones\/add\/?"/);

  // Which pages a partial reaches isn't known here, so its links count for all of them.
  assert.deepEqual(await rebuild(zones({ createZone: "add", deleteZone: "remove", listZones: "all" })), ["cites", "plain", "shared"]);
  assert.match(await html("shared"), /href="\/zones\/remove\/?"/);
});

const spec = (titles: { create: string; list: string }) => ({
  "api.json": JSON.stringify({
    openapi: "3.1.0",
    info: { title: "Zones", version: "1" },
    paths: {
      "/zones": {
        post: { operationId: "createZone", summary: titles.create, responses: { 200: { description: "OK" } } },
        get: { operationId: "listZones", summary: titles.list, responses: { 200: { description: "OK" } } },
      },
    },
  }),
});

// The site's own API also reaches pages through `virtual:nimbus/config`, so this
// holds without operations in the key. `remote-api-components-build.test.ts`
// covers the key.
test("incremental build: an operation's change rebuilds the pages showing it", { timeout: 240_000 }, async () => {
  const { rebuild, html } = await site(
    {
      "src/content.config.ts": FILES["src/content.config.ts"]
        .replace("docsCollection,", "docsCollection, apiCollection,")
        .replace("docs: ", "api: defineCollection(apiCollection()), docs: "),
      "src/content/docs/shows.mdx": page("Shows", '<ApiExample coordinate="api:createZone" />'),
      "src/content/docs/plain.mdx": page("Plain", "Nothing."),
      ...spec({ create: "Create a zone", list: "List zones" }),
    },
    { api: [{ collection: "api", spec: "./api.json" }] },
  );
  assert.match(await html("shows"), /<b>Create a zone<\/b>/);

  const changed = await rebuild(spec({ create: "Add a zone", list: "List zones" }));
  assert.ok(changed.includes("shows"));
  assert.match(await html("shows"), /<b>Add a zone<\/b>/);
});

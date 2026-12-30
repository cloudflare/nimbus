import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, type TestContext } from "node:test";
import sitemap from "@astrojs/sitemap";

import nimbus from "../src/index.js";
import {
  readRequestRouteInventory,
  type NimbusIntegrationOptions,
} from "../src/integration.js";
import {
  canonicalCollectionRouteComponent,
  compileRenderingPolicy,
  normalizeRouteComponent,
  routeComponentKeys,
} from "../src/_internal/rendering-policy.js";
import { AGENT_ENDPOINT_ASSET_GENERATION } from "../src/_internal/agent-endpoint-assets.js";
import { getCodeStyleCSS } from "../src/_internal/code-style-registry.js";
import { parseContentCollections } from "../src/_internal/parse-content-collections.js";
import {
  beginPreparedMarkdownLoad,
  commitPreparedMarkdownCollection,
  preparedMarkdownRootKey,
} from "../src/_internal/prepared-markdown-registry.js";
import {
  contentInventoryEntryUrl,
  requestInventoryEntryUrl,
  requestInventoryVersionStatusKey,
} from "../src/_internal/request-route-url.js";
import { validateNimbusConfig } from "../src/_internal/validate.js";
import { runningNimbusVersion } from "../src/_internal/upgrades.js";
import type { NimbusConfig, RenderingConfig } from "../src/types.js";
import { NO_ROUTES } from "../src/_internal/collection-mount.js";

const baseConfig = (rendering?: RenderingConfig): NimbusConfig => ({
  site: "https://example.test",
  title: "Docs",
  search: false,
  ...(rendering ? { rendering } : {}),
});

test("request inventory serves an index at its collection's URL and keeps other ids", () => {
  assert.equal(requestInventoryEntryUrl("", "index"), "/");
  assert.equal(requestInventoryEntryUrl("", "guides/index"), "/guides/index");
  assert.equal(requestInventoryEntryUrl("/blog", "index"), "/blog");
  assert.equal(requestInventoryEntryUrl("/api", "guides/index"), "/api/guides/index");
  assert.equal(
    requestInventoryVersionStatusKey("docs-v1", false, "v1"),
    "docs-v1",
  );
  assert.equal(requestInventoryVersionStatusKey("api", true, "v1"), "api@v1");
});

test("content inventory uses final IDs and each collection's actual render mode", () => {
  assert.equal(
    contentInventoryEntryUrl("", "1.1.1.1/encryption", false),
    "/1.1.1.1/encryption",
  );
  assert.equal(contentInventoryEntryUrl("", "index", false), "/");
  assert.equal(contentInventoryEntryUrl("", "index", true), "/");
  assert.equal(contentInventoryEntryUrl("/api", "index", true), "/api");
});

test("request inventory reader removes root and base-prefixed candidates", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-request-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const rootInventory = path.join(root, "_nimbus/request-route-inventory.json");
  const basedInventory = path.join(
    root,
    "docs/_nimbus/request-route-inventory.json",
  );
  await mkdir(path.dirname(rootInventory), { recursive: true });
  await mkdir(path.dirname(basedInventory), { recursive: true });
  await writeFile(
    rootInventory,
    JSON.stringify([{ collection: "docs", url: "/guide/" }]),
    "utf8",
  );
  await writeFile(basedInventory, "stale", "utf8");

  assert.deepEqual(
    readRequestRouteInventory(root, "/docs/", new Set(["docs"])),
    [
      {
        collection: "docs",
        url: "/guide/",
        request: true,
        discoverable: true,
        searchable: false,
        title: "/guide/",
        language: "en",
      },
    ],
  );
  await assert.rejects(readFile(rootInventory, "utf8"));
  await assert.rejects(readFile(basedInventory, "utf8"));

  await writeFile(
    basedInventory,
    JSON.stringify([{ collection: "docs", url: "/fallback/" }]),
    "utf8",
  );
  assert.equal(
    readRequestRouteInventory(root, "/docs/", new Set(["docs"]))[0]?.url,
    "/fallback/",
  );
  await assert.rejects(readFile(basedInventory, "utf8"));
});

test("request inventory reader removes malformed and invalid-shape files", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-request-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inventory = path.join(root, "_nimbus/request-route-inventory.json");
  await mkdir(path.dirname(inventory), { recursive: true });

  await writeFile(inventory, "{", "utf8");
  assert.throws(
    () => readRequestRouteInventory(root, "/", new Set()),
    /request route inventory is invalid/,
  );
  await assert.rejects(readFile(inventory, "utf8"));

  await writeFile(inventory, JSON.stringify([{}]), "utf8");
  assert.throws(
    () => readRequestRouteInventory(root, "/", new Set()),
    /contains an invalid entry/,
  );
  await assert.rejects(readFile(inventory, "utf8"));
});

test("request inventory rejects traversal and symlinked parents", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-request-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dist = path.join(root, "dist");
  const outside = path.join(root, "victim");
  const externalInventory = path.join(
    outside,
    "_nimbus/request-route-inventory.json",
  );
  await mkdir(path.dirname(externalInventory), { recursive: true });
  await writeFile(externalInventory, "external", "utf8");

  assert.throws(
    () => readRequestRouteInventory(dist, "/../victim/", new Set()),
    /escapes the build directory/,
  );
  assert.equal(await readFile(externalInventory, "utf8"), "external");

  await mkdir(dist, { recursive: true });
  try {
    await symlink(
      outside,
      path.join(dist, "docs"),
      process.platform === "win32" ? "junction" : "dir",
    );
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EPERM") {
      t.skip("directory links require elevated privileges");
      return;
    }
    throw err;
  }
  assert.throws(
    () => readRequestRouteInventory(dist, "/docs/", new Set()),
    /parent is not a real directory/,
  );
  assert.equal(await readFile(externalInventory, "utf8"), "external");
});

test("rendering config is optional and validates only build/request modes", () => {
  assert.equal(validateNimbusConfig(baseConfig()).rendering, undefined);
  assert.deepEqual(
    validateNimbusConfig(
      baseConfig({ default: "request", collections: { docs: "build" } }),
    ).rendering,
    { default: "request", collections: { docs: "build" } },
  );

  assert.throws(
    () => validateNimbusConfig(baseConfig({ default: "invalid" as never })),
    /rendering\.default: rendering mode must be either "build" or "request"/,
  );
  assert.throws(
    () =>
      validateNimbusConfig(
        baseConfig({ collections: { docs: "invalid" as never } }),
      ),
    /rendering\.collections\.docs: rendering mode must be either "build" or "request"/,
  );
  assert.throws(
    () =>
      validateNimbusConfig({
        ...baseConfig(),
        rendering: { default: "build", paths: {} },
      }),
    /Unknown rendering sub-key "paths"/,
  );
});

test("compiled policy applies the build default and collection overrides", () => {
  assert.deepEqual(compileRenderingPolicy(undefined, ["docs", "api"]), {
    default: "build",
    collections: { docs: "build", api: "build" },
  });
  assert.deepEqual(
    compileRenderingPolicy(
      { default: "request", collections: { docs: "build" } },
      ["docs", "api"],
    ),
    {
      default: "request",
      collections: { docs: "build", api: "request" },
    },
  );
});

test("compiled policy rejects overrides without canonical collection routes", () => {
  assert.throws(
    () =>
      compileRenderingPolicy({ collections: { typo: "request" } }, ["docs"]),
    /without a registered canonical catch-all route:[\s\S]*"typo"/,
  );
});

test("canonical route keys respect collection mounts and custom srcDir", () => {
  const root = path.join(path.sep, "workspace");
  const srcDir = path.join(root, "app");
  const versions = { others: ["v1"] };

  assert.equal(
    canonicalCollectionRouteComponent(srcDir, "docs", { versions, routes: NO_ROUTES }, root),
    path.join(srcDir, "pages", "[...slug].astro"),
  );
  assert.equal(
    canonicalCollectionRouteComponent(srcDir, "docs-v1", { versions, routes: NO_ROUTES }, root),
    path.join(srcDir, "pages", "v1", "[...slug].astro"),
  );
  assert.equal(
    canonicalCollectionRouteComponent(srcDir, "api", { versions, routes: NO_ROUTES }, root),
    path.join(srcDir, "pages", "api", "[...slug].astro"),
  );
  assert.deepEqual(
    routeComponentKeys(
      root,
      path.join(srcDir, "pages", "api", "[...slug].astro"),
    ),
    [
      normalizeRouteComponent(
        path.join(srcDir, "pages", "api", "[...slug].astro"),
      ),
      "app/pages/api/[...slug].astro",
    ],
  );
});

// A collection route with its paths, as built routes need.
const ROUTE_STUB = "---\nexport const getStaticPaths = paths;\n---\n";

async function setupIntegration(
  t: TestContext,
  rendering?: RenderingConfig,
  command: "dev" | "build" = "dev",
  contentConfig = 'export const collections = { docs: {}, blog: {}, "docs-v1": {} };\n',
  api?: NimbusConfig["api"],
  integrationOptions: Partial<NimbusIntegrationOptions> & {
    omitCanonicalDocsRoute?: boolean;
    files?: Record<string, string>;
  } = {},
  base = "",
  trailingSlash: "always" | "never" | "ignore" = "ignore",
  buildFormat: "directory" | "file" = "directory",
) {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-rendering-policy-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const write = async (relative: string, body: string) => {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body, "utf8");
  };
  await write(
    "nimbus.json",
    `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`,
  );
  await write("src/content.config.ts", contentConfig);
  await write("src/components.ts", "export const components = {};\n");
  const { omitCanonicalDocsRoute = false, files = {}, ...options } = integrationOptions;
  if (!omitCanonicalDocsRoute) {
    await write("src/pages/[...slug].astro", ROUTE_STUB);
  }
  await write("src/pages/blog/[...slug].astro", ROUTE_STUB);
  await write("src/pages/v1/[...slug].astro", ROUTE_STUB);
  await write("src/pages/api/[...slug].astro", ROUTE_STUB);
  await write(
    "src/content/docs/index.mdx",
    "# Docs\n\n```js\nconst requestRendered = true;\n```\n",
  );
  for (const [file, body] of Object.entries(files)) await write(file, body);

  const integration = nimbus(
    {
      ...baseConfig(rendering),
      versions: { current: "v2", others: ["v1"] },
      ...(api ? { api } : {}),
    },
    {
      validateMdx: false,
      admonitions: false,
      sitemap: false,
      markdown: { processor: {} as never },
      ...options,
    },
  );
  const setup = integration.hooks["astro:config:setup"];
  assert.ok(setup);
  const configUpdates: Array<Record<string, unknown>> = [];
  const injectedRoutes: unknown[] = [];
  await setup!({
    updateConfig: (update: Record<string, unknown>) => {
      configUpdates.push(update);
      return {} as never;
    },
    injectRoute: (route: unknown) => injectedRoutes.push(route),
    addWatchFile: () => {},
    config: {
      root: pathToFileURL(`${root}${path.sep}`),
      srcDir: pathToFileURL(`${path.join(root, "src")}${path.sep}`),
      cacheDir: pathToFileURL(`${path.join(root, ".cache")}${path.sep}`),
      base,
      trailingSlash,
      build: { format: buildFormat },
    },
    logger: {
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {},
      fork() {
        return this;
      },
    },
    command,
  } as never);

  const routeSetup = integration.hooks["astro:route:setup"];
  const configDone = integration.hooks["astro:config:done"];
  const routesResolved = integration.hooks["astro:routes:resolved"];
  const serverSetup = integration.hooks["astro:server:setup"];
  const buildStart = integration.hooks["astro:build:start"];
  const buildDone = integration.hooks["astro:build:done"];
  assert.ok(routeSetup);
  assert.ok(configDone);
  assert.ok(routesResolved);
  assert.ok(serverSetup);
  assert.ok(buildStart);
  assert.ok(buildDone);
  return {
    root,
    configUpdates,
    injectedRoutes,
    routeSetup: routeSetup!,
    configDone: configDone!,
    routesResolved: routesResolved!,
    serverSetup: serverSetup!,
    buildStart: buildStart!,
    buildDone: buildDone!,
  };
}

function resolvedNimbusRoutes(
  injectedRoutes: readonly unknown[],
  docsRendering: "build" | "request",
) {
  return [
    {
      pattern: "/[...slug]",
      entrypoint: "src/pages/[...slug].astro",
      type: "page",
      isPrerendered: docsRendering === "build",
      origin: "project",
    },
    {
      pattern: "/blog/[...slug]",
      entrypoint: "src/pages/blog/[...slug].astro",
      type: "page",
      isPrerendered: true,
      origin: "project",
    },
    {
      pattern: "/v1/[...slug]",
      entrypoint: "src/pages/v1/[...slug].astro",
      type: "page",
      isPrerendered: true,
      origin: "project",
    },
    ...injectedRoutes.map((route) => {
      const injected = route as { pattern: string; entrypoint: string | URL };
      return {
        pattern: injected.pattern,
        entrypoint:
          injected.entrypoint instanceof URL
            ? injected.entrypoint.href
            : injected.entrypoint,
        type: "endpoint",
        patternRegex: new RegExp(
          `^${injected.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        ),
        isPrerendered: true,
        origin: "project",
      };
    }),
  ];
}

const buildLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  fork() {
    return this;
  },
};

async function generateRequestSitemap(
  t: TestContext,
  entries: readonly Record<string, unknown>[],
  pages: readonly { pathname: string }[],
  sitemapOptions: NonNullable<NimbusIntegrationOptions["sitemap"]> = {},
  base = "/",
  trailingSlash: "always" | "never" | "ignore" = "ignore",
  buildFormat: "directory" | "file" = "directory",
  sitemapRoutes: readonly Record<string, unknown>[] = [],
  renderingMode: "build" | "request" = "request",
) {
  const integration = await setupIntegration(
    t,
    renderingMode === "request"
      ? { collections: { docs: "request" } }
      : undefined,
    "build",
    undefined,
    undefined,
    { sitemap: sitemapOptions },
    base,
    trailingSlash,
    buildFormat,
  );
  await integration.routeSetup({
    route: { component: "src/pages/[...slug].astro", prerender: true },
  } as never);
  integration.configDone({
    injectTypes: () => new URL("file:///noop"),
    config:
      renderingMode === "request"
        ? { output: "server", adapter: { name: "cloudflare" } }
        : { output: "static", adapter: null },
    buildOutput: renderingMode === "request" ? "server" : "static",
  } as never);
  const routes = [
    ...resolvedNimbusRoutes(integration.injectedRoutes, renderingMode),
    ...sitemapRoutes,
  ];
  for (let resolution = 0; resolution < 2; resolution++) {
    integration.routesResolved({ routes, logger: buildLogger } as never);
  }

  const sitemapIntegration = integration.configUpdates
    .flatMap(
      (update) =>
        (update.integrations as
          | Array<{
              name: string;
              hooks: Record<string, (...args: never[]) => unknown>;
            }>
          | undefined) ?? [],
    )
    .find((candidate) => candidate.name === "@astrojs/sitemap");
  assert.ok(sitemapIntegration);
  await sitemapIntegration.hooks["astro:config:done"]?.({
    config: {
      site: "https://example.test",
      base,
      trailingSlash,
      build: { format: buildFormat },
    },
  } as never);
  await sitemapIntegration.hooks["astro:routes:resolved"]?.({
    routes: sitemapRoutes,
  } as never);

  const dist = path.join(integration.root, "dist");
  await mkdir(path.join(dist, "_nimbus"), { recursive: true });
  await writeFile(
    path.join(dist, "_nimbus/request-route-inventory.json"),
    JSON.stringify(entries),
    "utf8",
  );
  const emittedPages = [
    ...pages,
    { pathname: "/_nimbus/request-route-inventory.json" },
  ];
  await integration.buildDone({
    dir: pathToFileURL(`${dist}${path.sep}`),
    pages: emittedPages,
    logger: buildLogger,
  } as never);
  await sitemapIntegration.hooks["astro:build:done"]?.({
    dir: pathToFileURL(`${dist}${path.sep}`),
    pages: emittedPages,
    logger: buildLogger,
  } as never);
  return readFile(path.join(dist, "sitemap-0.xml"), "utf8");
}

test("request-only sitemap uses upstream filtering, serialization, and deduplication", async (t) => {
  const serialized: string[] = [];
  const xml = await generateRequestSitemap(
    t,
    [
      { collection: "docs", url: "/runtime/", discoverable: true },
      { collection: "docs", url: "/runtime/", discoverable: true },
      { collection: "docs", url: "/private/", discoverable: false },
    ],
    [],
    {
      serialize: ({ url }) => {
        serialized.push(url);
        return { url, changefreq: "daily", priority: 0.7 };
      },
    },
  );

  assert.deepEqual(serialized, ["https://example.test/runtime/"]);
  assert.equal(
    xml.match(/<loc>https:\/\/example\.test\/runtime\/<\/loc>/g)?.length,
    1,
  );
  assert.doesNotMatch(xml, /private|request-route-inventory/);
  assert.match(xml, /<changefreq>daily<\/changefreq>/);
  assert.match(xml, /<priority>0\.7<\/priority>/);
});

test("noindex pages stay out of a prerendered sitemap with and without base", async (t) => {
  for (const base of ["/", "/docs"]) {
    const prefix = base === "/" ? "" : base;
    const xml = await generateRequestSitemap(
      t,
      [
        { collection: "docs", url: "/public/", discoverable: true },
        { collection: "docs", url: "/private/", discoverable: false },
      ],
      [{ pathname: "public/" }, { pathname: "private/" }],
      {},
      base,
      "ignore",
      "directory",
      [],
      "build",
    );
    assert.match(xml, new RegExp(`<loc>https://example\\.test${prefix}/public/</loc>`), base);
    assert.doesNotMatch(xml, /private/, base);
  }
});

test("mixed sitemap includes prerendered and request-rendered pages", async (t) => {
  const xml = await generateRequestSitemap(
    t,
    [{ collection: "docs", url: "/runtime/" }],
    [{ pathname: "/built/" }],
  );

  assert.match(xml, /<loc>https:\/\/example\.test\/built\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/example\.test\/runtime\/<\/loc>/);
});

const SITEMAP_ROOT_POLICIES = [
  ["/docs", "ignore", "directory", "https://example.test/docs/"],
  ["/docs/", "always", "directory", "https://example.test/docs/"],
  ["/docs", "never", "directory", "https://example.test/docs"],
  ["/docs/", "always", "file", "https://example.test/docs/"],
  ["/docs", "never", "file", "https://example.test/docs"],
  ["/docs", "ignore", "file", "https://example.test/docs"],
] as const;

test("sitemap deduplicates the deployment root across trailing slash policies", async (t) => {
  const rootRoute = {
    pattern: "/",
    entrypoint: "src/pages/index.astro",
    type: "page",
    pathname: "/",
    generate: () => "/",
    fallbackRoutes: [],
    isPrerendered: true,
    origin: "project",
  };
  for (const [base, trailingSlash, buildFormat, expected] of SITEMAP_ROOT_POLICIES) {
    const serialized: string[] = [];
    const xml = await generateRequestSitemap(
      t,
      [],
      [{ pathname: "" }],
      {
        serialize: ({ url }) => {
          serialized.push(url);
          return { url };
        },
      },
      base,
      trailingSlash,
      buildFormat,
      [rootRoute],
      "build",
    );

    assert.deepEqual(serialized, [expected]);
    assert.equal(
      xml.match(/<loc>https:\/\/example\.test\/docs\/?<\/loc>/g)?.length,
      1,
    );
    assert.match(
      xml,
      new RegExp(`<loc>${expected.replaceAll("/", "\\/")}<\\/loc>`),
    );
  }
});

test("sitemap preserves a custom-only bare deployment root", async (t) => {
  const customPages = ["https://example.test/docs"];
  const serialized: string[] = [];
  const xml = await generateRequestSitemap(
    t,
    [],
    [],
    {
      customPages,
      serialize: (item) => {
        serialized.push(item.url);
        return item;
      },
    },
    "/docs",
  );

  assert.match(xml, /<loc>https:\/\/example\.test\/docs<\/loc>/);
  assert.deepEqual(serialized, ["https://example.test/docs"]);
  assert.deepEqual(customPages, ["https://example.test/docs"]);
});

test("sitemap keeps one canonical request root across policies and repeated route resolution", async (t) => {
  for (const [base, trailingSlash, buildFormat, expected] of SITEMAP_ROOT_POLICIES) {
    for (const entries of [
      [],
      [{ collection: "docs", url: "/", request: true, discoverable: true }],
    ]) {
      const customPages = entries.length ? [expected] : [];
      const serialized: string[] = [];
      const xml = await generateRequestSitemap(
        t,
        entries,
        [],
        {
          customPages,
          serialize: ({ url }) => {
            serialized.push(url);
            return { url };
          },
        },
        base,
        trailingSlash,
        buildFormat,
        [
          {
            pattern: "/",
            entrypoint: "src/pages/index.astro",
            type: "page",
            pathname: "/",
            generate: () => "/",
            fallbackRoutes: [],
            isPrerendered: false,
            origin: "project",
          },
        ],
      );

      assert.deepEqual(serialized, [expected]);
      assert.deepEqual(
        [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]),
        [expected],
      );
      assert.deepEqual(customPages, entries.length ? [expected] : []);
    }
  }
});

test("sitemap deduplicates mixed routes for every trailing slash policy", async (t) => {
  for (const [base, trailingSlash, buildFormat, root] of SITEMAP_ROOT_POLICIES) {
    const xml = await generateRequestSitemap(
      t,
      [
        {
          collection: "docs",
          url: "/guide/",
          request: true,
          discoverable: true,
        },
      ],
      [{ pathname: "guide" }],
      {},
      base,
      trailingSlash,
      buildFormat,
    );

    assert.equal(
      xml.match(/<loc>https:\/\/example\.test\/docs\/guide\/?<\/loc>/g)?.length,
      1,
    );

    const requestOnlyXml = await generateRequestSitemap(
      t,
      [
        {
          collection: "docs",
          url: "/request-only/",
          request: true,
          discoverable: true,
        },
      ],
      [],
      {},
      base,
      trailingSlash,
      buildFormat,
    );
    const suffix = root.endsWith("/") ? "/" : "";
    assert.match(
      requestOnlyXml,
      new RegExp(
        `<loc>https://example\\.test/docs/request-only${suffix}</loc>`,
      ),
    );
  }
});

test("sitemap compares encoded and decoded route identities symmetrically", async (t) => {
  const xml = await generateRequestSitemap(
    t,
    [
      {
        collection: "docs",
        url: "/café",
        request: true,
        discoverable: true,
      },
    ],
    [{ pathname: "caf%C3%A9" }],
    {},
    "/docs",
  );

  assert.equal(
    xml.match(/<loc>https:\/\/example\.test\/docs\/caf%C3%A9\/?<\/loc>/g)
      ?.length,
    1,
  );
});

test("sitemap keeps logical routes that begin with the deployment base", async (t) => {
  const xml = await generateRequestSitemap(
    t,
    [
      {
        collection: "docs",
        url: "/guide",
        request: true,
        discoverable: true,
      },
    ],
    [{ pathname: "docs/guide" }],
    {},
    "/docs",
  );

  assert.match(xml, /<loc>https:\/\/example\.test\/docs\/guide\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/example\.test\/docs\/docs\/guide<\/loc>/);
});

test("sitemap accepts custom page inventories above the argument limit", async (t) => {
  const customPages = Array.from(
    { length: 130_000 },
    (_, index) => `https://example.test/custom-${index}/`,
  );

  await assert.doesNotReject(() =>
    setupIntegration(t, undefined, "dev", undefined, undefined, {
      sitemap: { customPages },
    }),
  );
});

test("upstream sitemap chunks request pages read from a mutable customPages array", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-sitemap-chunks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const customPages: string[] = [];
  const integration = sitemap({ customPages, entryLimit: 2 });
  await integration.hooks["astro:config:done"]?.({
    config: {
      site: "https://example.test",
      base: "/",
      trailingSlash: "ignore",
      build: { format: "directory" },
    },
  } as never);
  await integration.hooks["astro:routes:resolved"]?.({ routes: [] } as never);

  customPages.push(
    "https://example.test/runtime-1/",
    "https://example.test/runtime-2/",
    "https://example.test/runtime-2/",
    "https://example.test/runtime-3/",
    "https://example.test/runtime-4/",
  );
  await integration.hooks["astro:build:done"]?.({
    dir: pathToFileURL(`${root}${path.sep}`),
    pages: [{ pathname: "/built/" }],
    logger: buildLogger,
  } as never);

  const files = (await readdir(root))
    .filter((file) => /^sitemap-\d+\.xml$/.test(file))
    .sort();
  assert.equal(files.length, 3);
  const chunks = await Promise.all(
    files.map((file) => readFile(path.join(root, file), "utf8")),
  );
  assert.equal(
    chunks.reduce(
      (count, xml) => count + (xml.match(/<url>/g)?.length ?? 0),
      0,
    ),
    5,
  );
  assert.ok(chunks.every((xml) => (xml.match(/<url>/g)?.length ?? 0) <= 2));
  assert.match(
    await readFile(path.join(root, "sitemap-index.xml"), "utf8"),
    /sitemap-2\.xml/,
  );
});

test("request inventory is removed before downstream build failures", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { docs: "request" } },
    "build",
  );
  integration.configDone({
    injectTypes: () => new URL("file:///noop"),
    config: { output: "server", adapter: { name: "cloudflare" } },
    buildOutput: "server",
  } as never);
  integration.routesResolved({
    routes: resolvedNimbusRoutes(integration.injectedRoutes, "build"),
    logger: buildLogger,
  } as never);
  const dist = path.join(integration.root, "dist");
  const inventory = path.join(dist, "_nimbus/request-route-inventory.json");
  await mkdir(path.dirname(inventory), { recursive: true });
  await writeFile(
    inventory,
    JSON.stringify([{ collection: "docs", url: "/guide/" }]),
    "utf8",
  );

  await assert.rejects(
    integration.buildDone({
      dir: pathToFileURL(`${dist}${path.sep}`),
      pages: [{ pathname: "/_nimbus/request-route-inventory.json" }],
      logger: buildLogger,
    } as never),
  );
  await assert.rejects(readFile(inventory, "utf8"));
});

test("route policy independently selects canonical collection catch-alls", async (t) => {
  const { routeSetup } = await setupIntegration(t, {
    default: "request",
    collections: { docs: "build", blog: "request" },
  });
  const docs = { component: "src/pages/[...slug].astro", prerender: false };
  const blog = { component: "src/pages/blog/[...slug].astro", prerender: true };
  const version = {
    component: "src/pages/v1/[...slug].astro",
    prerender: true,
  };
  const nearMatch = {
    component: "src/pages/blog/[...path].astro",
    prerender: true,
  };

  await routeSetup({ route: docs } as never);
  await routeSetup({ route: blog } as never);
  await routeSetup({ route: version } as never);
  await routeSetup({ route: nearMatch } as never);

  assert.equal(docs.prerender, true);
  assert.equal(blog.prerender, false);
  assert.equal(version.prerender, false);
  assert.equal(nearMatch.prerender, true);
});

test("the rendering default does not reach collections the config does not name", async (t) => {
  const { routeSetup } = await setupIntegration(t, {
    default: "request",
    collections: { docs: "build" },
  });
  const blog = { component: "src/pages/blog/[...slug].astro", prerender: true };
  await routeSetup({ route: blog } as never);
  // `blog` is not `docs`, a version, an API collection, or named in
  // `rendering.collections`, so the policy leaves its route alone.
  assert.equal(blog.prerender, true);
});

test("omitted rendering policy builds every route Nimbus manages, collections included", async (t) => {
  const integration = await setupIntegration(t, undefined, "build", undefined, undefined, {
    files: { "src/pages/blog/[...slug].astro": '---\nimport { getCollectionStaticPaths } from "@cloudflare/nimbus-docs/runtime";\nexport const getStaticPaths = getCollectionStaticPaths("blog");\n---\n' },
  });
  const docs = { component: "src/pages/[...slug].astro", prerender: false };
  const blog = { component: "src/pages/blog/[...slug].astro", prerender: false };

  await integration.routeSetup({ route: docs } as never);
  await integration.routeSetup({ route: blog } as never);

  assert.equal(docs.prerender, true);
  assert.equal(blog.prerender, true);
  // Three infrastructure routes, and the coordinate manifest.
  assert.equal(integration.injectedRoutes.length, 4);

  integration.configDone({
    injectTypes: () => new URL("file:///noop"),
    config: { output: "static" },
    buildOutput: "static",
  } as never);
  integration.routesResolved({
    routes: resolvedNimbusRoutes(integration.injectedRoutes, "build"),
    logger: buildLogger,
  } as never);
  const dist = path.join(integration.root, "dist");
  await mkdir(path.join(dist, "_nimbus"), { recursive: true });
  await writeFile(
    path.join(dist, "_nimbus/request-route-inventory.json"),
    "[]",
    "utf8",
  );
  await integration.buildDone({
    dir: pathToFileURL(`${dist}${path.sep}`),
    pages: [{ pathname: "/_nimbus/request-route-inventory.json" }],
    logger: {
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {},
      fork() {
        return this;
      },
    },
  } as never);
  const routeTruth = JSON.parse(
    await readFile(path.join(integration.root, ".nimbus/routes.json"), "utf8"),
  );
  assert.deepEqual(routeTruth.knownRoutes, []);
});

test("opaque version registrations still reach the request inventory", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { "docs-v1": "request" } },
    "build",
    "const collections = makeCollections(); export { collections };\n",
  );
  const plugins = integration.configUpdates.flatMap(
    (update) =>
      (update.vite as { plugins?: unknown[] } | undefined)?.plugins ?? [],
  ) as Array<{
    name?: string;
    resolveId?(id: string): string | undefined;
    load?(id: string): string | undefined;
  }>;
  const virtualConfig = plugins.find(
    (plugin) => plugin.name === "nimbus-docs:virtual-config",
  );
  assert.ok(virtualConfig?.resolveId && virtualConfig.load);
  const resolved = virtualConfig.resolveId("virtual:nimbus/config");
  assert.ok(resolved);
  // The page-collection list comes from the registry record, not from
  // parsing content.config.ts, so the opaque registration is irrelevant.
  const preparedRoot = preparedMarkdownRootKey(integration.root);
  for (const collection of ["docs", "docs-v1"]) {
    const epoch = beginPreparedMarkdownLoad(preparedRoot, collection, true);
    commitPreparedMarkdownCollection(
      preparedRoot,
      collection,
      epoch,
      { generation: AGENT_ENDPOINT_ASSET_GENERATION, base: "/" },
      [],
    );
  }
  const source = (await virtualConfig.load(resolved)) ?? "";
  assert.match(source, /requestRenderingCollections = \["docs-v1"\]/);
  assert.match(source, /indexedCollections = \["docs","docs-v1"\]/);
});

test("an explicitly empty rendering policy applies the build default", async (t) => {
  const { routeSetup } = await setupIntegration(t, {});
  const docs = { component: "src/pages/[...slug].astro", prerender: false };
  const blog = {
    component: "src/pages/blog/[...slug].astro",
    prerender: false,
  };

  await routeSetup({ route: docs } as never);
  await routeSetup({ route: blog } as never);

  assert.equal(docs.prerender, true);
  // An unnamed collection's route keeps its own prerender value; after
  // content sync the build fails if `blog` is a page collection with a
  // catch-all route that `rendering` doesn't cover.
  assert.equal(blog.prerender, false);
});

test("production request rendering requires an adapter", async (t) => {
  const staticBuild = await setupIntegration(
    t,
    { collections: { docs: "request" } },
    "build",
  );
  assert.throws(
    () =>
      staticBuild.configDone({
        injectTypes: () => new URL("file:///noop"),
        config: { output: "static", adapter: null },
        buildOutput: "static",
      } as never),
    /rendering mode "request" needs a server adapter.*add adapter-node/,
  );

  const adapterlessBuild = await setupIntegration(
    t,
    { collections: { docs: "request" } },
    "build",
  );
  assert.throws(
    () =>
      adapterlessBuild.configDone({
        injectTypes: () => new URL("file:///noop"),
        config: { output: "server", adapter: null },
        buildOutput: "server",
      } as never),
    /rendering mode "request" needs a server adapter/,
  );

  const serverBuild = await setupIntegration(
    t,
    { collections: { docs: "request" } },
    "build",
  );
  assert.doesNotThrow(() =>
    serverBuild.configDone({
      injectTypes: () => new URL("file:///noop"),
      config: { output: "server", adapter: { name: "cloudflare" } },
      buildOutput: "server",
    } as never),
  );

  for (const name of ["node", "@astrojs/netlify", "@astrojs/vercel", "test:adapter"]) {
    assert.doesNotThrow(() =>
      serverBuild.configDone({
        injectTypes: () => new URL("file:///noop"),
        config: { output: "server", adapter: { name } },
        buildOutput: "server",
      } as never),
    );
  }
});

test("generated API request rendering retains its adapter compatibility guard", async (t) => {
  const api = [{ collection: "api", spec: { openapi: "3.1.0", info: { title: "Example", version: "1" }, paths: { "/ping": { get: { operationId: "ping", responses: { "200": { description: "OK" } } } } } } }];
  for (const mode of ["build", "request"] as const) {
    const integration = await setupIntegration(t, { collections: { docs: "request", api: mode } }, "build", 'export const collections = { docs: {}, "docs-v1": {}, api: {} };\n', api);
    const configure = () => integration.configDone({
      injectTypes: () => new URL("file:///noop"),
      config: { output: "server", adapter: { name: "@astrojs/node" } },
      buildOutput: "server",
    } as never);
    if (mode === "request") assert.throws(configure, /generated API rendering.*currently requires `@astrojs\/cloudflare`/);
    else assert.doesNotThrow(configure);
  }
});

test("unbundled API adapter errors recommend only supported adapters", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { api: "request" } },
    "build",
    "export const collections = { api: {} };\n",
    [
      {
        collection: "api",
        spec: {
          openapi: "3.1.0",
          info: { title: "API", version: "1" },
          paths: {
            "/ping": {
              get: {
                operationId: "ping",
                responses: { "200": { description: "OK" } },
              },
            },
          },
        },
        bundle: false,
      },
    ],
  );
  for (const output of ["static", "server"] as const) {
    assert.throws(
      () =>
        integration.configDone({
          injectTypes: () => new URL("file:///noop"),
          config: { output, adapter: null },
          buildOutput: output,
        } as never),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /api bundle: false/);
        assert.match(
          error.message,
          /add adapter-node/,
        );
        assert.doesNotMatch(error.message, /vercel|netlify/);
        return true;
      },
    );
  }
});

test("required canonical routes retain rendering policy when their file is missing", async (t) => {
  const integration = await setupIntegration(
    t,
    { default: "request" },
    "build",
    'export const collections = { docs: {}, blog: {}, "docs-v1": {} };\n',
    undefined,
    { omitCanonicalDocsRoute: true },
  );
  const canonical = {
    component: "src/pages/[...slug].astro",
    prerender: true,
  };
  const moved = {
    component: "src/pages/docs/[...slug].astro",
    prerender: true,
  };

  await integration.routeSetup({ route: canonical } as never);
  await integration.routeSetup({ route: moved } as never);

  assert.equal(canonical.prerender, false);
  assert.equal(moved.prerender, true);
  assert.throws(
    () =>
      integration.configDone({
        injectTypes: () => new URL("file:///noop"),
        config: { output: "static", adapter: null },
        buildOutput: "static",
      } as never),
    /rendering mode "request" needs a server adapter/,
  );
});

test("production API request rendering is accepted with model packaging", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { api: "request" } },
    "build",
    'export const collections = { docs: {}, "docs-v1": {}, api: {} };\n',
    [
      {
        collection: "api",
        spec: {
          openapi: "3.1.0",
          info: { title: "API", version: "1" },
          paths: {
            "/ping": {
              get: {
                operationId: "ping",
                responses: { "200": { description: "OK" } },
              },
            },
          },
        },
      },
    ],
  );
  assert.doesNotThrow(() =>
    integration.configDone({
      injectTypes: () => new URL("file:///noop"),
      config: { output: "server", adapter: { name: "cloudflare" } },
      buildOutput: "server",
    } as never),
  );
});

test("configured request routes are explained to the build invariant", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { docs: "request", blog: "build" } },
    "build",
  );
  const route = {
    component: "src/pages/[...slug].astro",
    prerender: true,
  };
  await integration.routeSetup({ route } as never);
  integration.configDone({
    injectTypes: () => new URL("file:///noop"),
    config: { output: "server", adapter: { name: "cloudflare" } },
    buildOutput: "server",
  } as never);
  integration.routesResolved({
    routes: resolvedNimbusRoutes(integration.injectedRoutes, "request"),
    logger: buildLogger,
  } as never);
  const preparedRoot = preparedMarkdownRootKey(integration.root);
  for (const [collection, entries] of [
    [
      "docs",
      [
        {
          id: "index",
          body: "# Docs\n\n```js\nconst requestRendered = true;\n```\n",
          data: { title: "Docs" },
        },
      ],
    ],
    ["blog", []],
    ["docs-v1", []],
  ] as const) {
    const epoch = beginPreparedMarkdownLoad(preparedRoot, collection, true);
    commitPreparedMarkdownCollection(
      preparedRoot,
      collection,
      epoch,
      { generation: AGENT_ENDPOINT_ASSET_GENERATION, base: "/" },
      entries,
    );
  }
  await integration.buildStart({ logger: buildLogger } as never);

  const dist = path.join(integration.root, "dist");
  await mkdir(path.join(dist, "_nimbus"), { recursive: true });
  await writeFile(
    path.join(dist, "_nimbus/request-route-inventory.json"),
    JSON.stringify([
      { collection: "docs", url: "/guide/" },
      { collection: "docs", url: "/built/" },
      { collection: "blog", url: "/blog/post/" },
    ]),
    "utf8",
  );
  const infos: string[] = [];
  await assert.doesNotReject(() =>
    integration.buildDone({
      dir: pathToFileURL(`${dist}${path.sep}`),
      pages: [
        { pathname: "/built" },
        { pathname: "/foo/_nimbus/request-route-inventory.json" },
        { pathname: "/_nimbus/request-route-inventory.json" },
      ],
      logger: {
        info: (message: string) => infos.push(message),
        warn: () => {},
        error: () => {},
        debug: () => {},
        fork() {
          return this;
        },
      },
    } as never),
  );
  assert.equal(route.prerender, false);
  assert.ok(
    infos.some((message) => /docs prerendered=1\/2 \(1 moved\)/.test(message)),
  );
  // Every build dates its route truth; the rest is exact.
  const { builtAt, ...truth } = JSON.parse(
    await readFile(path.join(integration.root, ".nimbus/routes.json"), "utf8"),
  ) as { builtAt: string };
  assert.ok(!Number.isNaN(Date.parse(builtAt)));
  assert.deepEqual(truth, {
    version: 3,
    base: "",
    knownRoutes: [
      "/built",
      "/foo/_nimbus/request-route-inventory.json",
      "/guide",
    ],
    redirects: [],
    redirectPages: [],
    redirectRules: "cloudflare",
    mounts: { docs: "", "docs-v1": "/v1", blog: "/blog" },
    opaqueNamespaces: [],
  });
  assert.equal(
    integration.injectedRoutes.some(
      (candidate) =>
        (candidate as { pattern?: string }).pattern ===
        "/_nimbus/request-route-inventory.json",
    ),
    true,
  );
  await assert.rejects(() =>
    readFile(path.join(dist, "_nimbus/request-route-inventory.json"), "utf8"),
  );
  assert.match(
    await readFile(path.join(dist, "_nimbus/shiki.css"), "utf8"),
    /\.nb-shiki-/,
  );
});

test("dev setup preserves pre-registered request styles", async (t) => {
  const integration = await setupIntegration(t, {
    collections: { docs: "request" },
  });
  assert.match(getCodeStyleCSS(), /\.nb-shiki-/);
  await integration.serverSetup({
    server: {
      middlewares: { use: () => {} },
      watcher: { add: () => {}, on: () => {} },
      config: { logger: { error: () => {} } },
    },
  } as never);
  assert.match(getCodeStyleCSS(), /\.nb-shiki-/);
});

test("collection parsing reports whether registrations are complete", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "nimbus-collection-parse-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, "content.config.ts");

  await writeFile(file, "export const collections = { docs: {}, blog: {} };\n");
  assert.deepEqual(await parseContentCollections(file), {
    names: ["docs", "blog"],
    complete: true,
  });

  await writeFile(file, 'export const collections = { docs: {}, "docs-v1.2": {} };\n');
  assert.deepEqual(await parseContentCollections(file), {
    names: ["docs", "docs-v1.2"],
    complete: true,
  });

  await writeFile(
    file,
    "export const collections = { docs: {}, ...extras, [name]: value };\n",
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: ["docs"],
    complete: false,
  });

  await writeFile(file, "const all = {}; export { all as collections };\n");
  assert.deepEqual(await parseContentCollections(file), {
    names: [],
    complete: false,
  });

  await writeFile(
    file,
    "export const collections = { docs: {} }; collections.blog = {};\n",
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: ["docs"],
    complete: false,
  });

  await writeFile(
    file,
    "export const collections = {}; const registered = collections; registered.docs = {};\n",
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: [],
    complete: false,
  });

  await writeFile(file, "export const collections = {}; register(collections);\n");
  assert.deepEqual(await parseContentCollections(file), {
    names: [],
    complete: false,
  });

  await writeFile(
    file,
    "function registerDocs() { collections.docs = {}; }\nexport const collections = {};\nregisterDocs();\n",
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: [],
    complete: false,
  });

  await writeFile(
    file,
    'import { defineCollection } from "astro:content";\nimport { docsCollection } from "@cloudflare/nimbus-docs/content";\nexport const collections = { api: {} };\n',
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: ["api"],
    complete: true,
  });

  await writeFile(
    file,
    "export const collections = { docs: {} }; type Name = keyof typeof collections;\n",
  );
  assert.deepEqual(await parseContentCollections(file), {
    names: ["docs"],
    complete: true,
  });
});

test("opaque registrations no longer gate the request policy", async (t) => {
  const contentConfig =
    'const extras = {}; export const collections = { docs: {}, "docs-v1": {}, ...extras };\n';
  // Which collections are pages comes from the registry record, never from
  // parsing content.config.ts, so opaque registrations can't block setup.
  await assert.doesNotReject(() =>
    setupIntegration(t, { default: "request" }, "build", contentConfig),
  );
  await assert.doesNotReject(() =>
    setupIntegration(
      t,
      { default: "request" },
      "build",
      "const all = {}; export { all as collections };\n",
    ),
  );

  const knownOverride = await setupIntegration(
    t,
    { collections: { docs: "request" } },
    "build",
    contentConfig,
  );
  const docs = { component: "src/pages/[...slug].astro", prerender: true };
  await knownOverride.routeSetup({ route: docs } as never);
  assert.equal(docs.prerender, false);
  const injected = knownOverride.injectedRoutes.find((route) =>
    (route as { pattern: string }).pattern.includes("request-route-inventory"),
  ) as {
    entrypoint: URL;
  };
  assert.equal(injected.entrypoint.protocol, "file:");
  assert.match(injected.entrypoint.pathname, /request-route-inventory\.ts$/);
});

// ---------------------------------------------------------------------------
// Post-sync page checks: the record (not content.config.ts) decides which
// collections are pages, and the build verifies the policy against it.
// ---------------------------------------------------------------------------

function commitPageCollections(
  projectRoot: string,
  collections: readonly string[],
): void {
  const preparedRoot = preparedMarkdownRootKey(projectRoot);
  for (const collection of collections) {
    const epoch = beginPreparedMarkdownLoad(preparedRoot, collection, true);
    commitPreparedMarkdownCollection(
      preparedRoot,
      collection,
      epoch,
      { generation: AGENT_ENDPOINT_ASSET_GENERATION, base: "/" },
      [],
    );
  }
}

test("a rendering.collections key that isn't a page collection fails after sync", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { docs: "build", blog: "request" } },
    "build",
  );
  commitPageCollections(integration.root, ["docs", "docs-v1"]);
  await assert.rejects(
    integration.buildStart({ logger: buildLogger } as never),
    /rendering\.collections names a collection that is not a Nimbus page collection[\s\S]*"blog"/,
  );
});

test("a page collection with an uncovered catch-all route fails after sync", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { docs: "build" } },
    "build",
  );
  commitPageCollections(integration.root, ["docs", "docs-v1", "blog"]);
  await assert.rejects(
    integration.buildStart({ logger: buildLogger } as never),
    /doesn't cover page collection.*"blog".*Add "blog" to rendering\.collections/s,
  );
});

test("a versions.others entry without a page collection fails after sync", async (t) => {
  const integration = await setupIntegration(t, undefined, "build");
  commitPageCollections(integration.root, ["docs"]);
  await assert.rejects(
    integration.buildStart({ logger: buildLogger } as never),
    /versions\.others.*docs-v1/s,
  );
});

test("the build writes .nimbus/page-collections.json for nimbus-docs check", async (t) => {
  const integration = await setupIntegration(
    t,
    { collections: { docs: "build", blog: "build" } },
    "build",
  );
  commitPageCollections(integration.root, ["docs", "docs-v1", "blog"]);
  await integration.buildStart({ logger: buildLogger } as never);
  const file = path.join(integration.root, ".nimbus", "page-collections.json");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
    version: 1,
    collections: ["docs", "docs-v1", "blog"],
    mdxFiles: [],
  });
});

const resolvedRoutes = (...components: string[]) => components.map((entrypoint) => ({ entrypoint, type: "page", segments: [], params: [] }));

test("route files that don't match rendering get one warning listing them", async (t) => {
  const integration = await setupIntegration(t, {
    default: "request",
    collections: { docs: "request", blog: "build" },
  });
  await writeFile(
    path.join(integration.root, "astro.config.ts"),
    'import nimbus from "@cloudflare/nimbus-docs";\nexport default { integrations: [nimbus({ site: "https://docs.example.com", title: "X", rendering: { default: "request", collections: { docs: "request", blog: "build" } } })] };\n',
    "utf8",
  );
  const built =
    '---\nimport { getDocsStaticPaths } from "@cloudflare/nimbus-docs";\nexport const prerender = true;\nexport const getStaticPaths = getDocsStaticPaths;\n---\n';
  const request = "---\nexport const prerender = false;\n---\n";
  await writeFile(path.join(integration.root, "src/pages/[...slug].astro"), built, "utf8");
  await writeFile(path.join(integration.root, "src/pages/blog/[...slug].astro"), built, "utf8");
  await writeFile(path.join(integration.root, "src/pages/v1/[...slug].astro"), request, "utf8");
  for (const component of ["src/pages/[...slug].astro", "src/pages/blog/[...slug].astro", "src/pages/v1/[...slug].astro"])
    await integration.routeSetup({ route: { component, prerender: true } } as never);
  const warnings: string[] = [];
  const logger = { info() {}, warn: (message: string) => warnings.push(message), error() {}, debug() {} };
  const routes = resolvedRoutes("src/pages/[...slug].astro", "src/pages/blog/[...slug].astro", "src/pages/v1/[...slug].astro");
  integration.routesResolved({ routes, logger } as never);
  integration.routesResolved({ routes, logger } as never);

  assert.equal(warnings.length, 1);
  assert.match(
    warnings[0]!,
    new RegExp(
      "^1 route file doesn't match `rendering`, which wins at build:\n" +
        "  src/pages/\\[\\.\\.\\.slug\\]\\.astro: file builds ahead of time, `rendering` renders \"docs\" on request\n" +
        "Run `.*check --fix` to update it\\. Until then, Astro may warn that getStaticPaths is ignored",
      "u",
    ),
  );
});

test("a route file removed in dev drops out of the warning", async (t) => {
  const integration = await setupIntegration(t, { default: "request", collections: { docs: "request", blog: "request" } });
  const built = "---\nexport const prerender = true;\n---\n";
  const [docs, blog] = ["src/pages/[...slug].astro", "src/pages/blog/[...slug].astro"];
  for (const component of [docs, blog]) {
    await writeFile(path.join(integration.root, component), built, "utf8");
    await integration.routeSetup({ route: { component, prerender: true } } as never);
  }
  const warnings: string[] = [];
  const logger = { info() {}, warn: (message: string) => warnings.push(message), error() {}, debug() {} };
  integration.routesResolved({ routes: resolvedRoutes(docs, blog), logger } as never);
  integration.routesResolved({ routes: resolvedRoutes(docs), logger } as never);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0]!, /^2 route files/);
  assert.match(warnings[1]!, /^1 route file doesn't match/);
  assert.doesNotMatch(warnings[1]!, /blog/);
});

test("a request-rendered route with getStaticPaths is reported, whatever its prerender line", async (t) => {
  const integration = await setupIntegration(t, { default: "request" });
  await writeFile(
    path.join(integration.root, "src/pages/[...slug].astro"),
    "---\nexport const getStaticPaths = paths;\n---\n",
    "utf8",
  );
  await integration.routeSetup({ route: { component: "src/pages/[...slug].astro", prerender: true } } as never);
  const warnings: string[] = [];
  integration.routesResolved({
    routes: resolvedRoutes("src/pages/[...slug].astro"),
    logger: { info() {}, warn: (m: string) => warnings.push(m), error() {}, debug() {} },
  } as never);
  assert.match(warnings[0] ?? "", /src\/pages\/\[\.\.\.slug\]\.astro: file builds ahead of time, `rendering` renders "docs" on request/);
});

test("a built dynamic route with no getStaticPaths fails the build, naming the fix", async (t) => {
  const integration = await setupIntegration(t, { default: "build" }, "build");
  await writeFile(
    path.join(integration.root, "astro.config.ts"),
    'import nimbus from "@cloudflare/nimbus-docs";\nexport default { integrations: [nimbus({ site: "https://docs.example.com", title: "X", rendering: { default: "build" } })] };\n',
    "utf8",
  );
  await writeFile(path.join(integration.root, "src/pages/[...slug].astro"), "---\n---\n", "utf8");
  await writeFile(
    path.join(integration.root, "src/pages/llms.txt.ts"),
    'import { llmsRoute } from "@cloudflare/nimbus-docs/agent-endpoints";\nexport const { GET } = llmsRoute();\n',
    "utf8",
  );
  await integration.routeSetup({ route: { component: "src/pages/[...slug].astro", prerender: true } } as never);
  await integration.routeSetup({ route: { component: "src/pages/llms.txt.ts", prerender: true } } as never);
  assert.throws(
    () => integration.routesResolved({ routes: resolvedRoutes("src/pages/[...slug].astro", "src/pages/llms.txt.ts"), logger: buildLogger } as never),
    /A dynamic route is built ahead of time with no getStaticPaths, so Astro can't build it:\n  src\/pages\/\[\.\.\.slug\]\.astro\nRun .*check --fix.* to add getStaticPaths to it\..*reference\/rendering\//s,
  );
});

test("when check --fix can't plan the edits, the advice says to edit by hand and why", async (t) => {
  const integration = await setupIntegration(t, { default: "build" }, "build");
  await writeFile(path.join(integration.root, "astro.config.ts"), "export default makeConfig();\n", "utf8");
  await writeFile(path.join(integration.root, "src/pages/[...slug].astro"), "---\n---\n", "utf8");
  await integration.routeSetup({ route: { component: "src/pages/[...slug].astro", prerender: true } } as never);
  assert.throws(
    () => integration.routesResolved({ routes: resolvedRoutes("src/pages/[...slug].astro"), logger: buildLogger } as never),
    (error: Error) => {
      assert.match(error.message, /check --fix` can't edit route files here \(the Nimbus config can't be read statically\), so edit it by hand\./u);
      assert.doesNotMatch(error.message, /Run `/u);
      return true;
    },
  );
});

test("a built dynamic route only an author can fix gets its own step, not the fix command", async (t) => {
  const integration = await setupIntegration(t, { default: "build" }, "build");
  await writeFile(
    path.join(integration.root, "astro.config.ts"),
    'import nimbus from "@cloudflare/nimbus-docs";\nexport default { output: "server", integrations: [nimbus({ site: "https://docs.example.com", title: "X", rendering: { default: "build" } })] };\n',
    "utf8",
  );
  await writeFile(path.join(integration.root, "src/pages/[...slug].astro"), "---\nexport const prerender = import.meta.env.PROD;\n---\n", "utf8");
  await integration.routeSetup({ route: { component: "src/pages/[...slug].astro", prerender: true } } as never);
  assert.throws(
    () => integration.routesResolved({ routes: resolvedRoutes("src/pages/[...slug].astro"), logger: buildLogger } as never),
    (error: Error) => {
      assert.match(error.message, /^A dynamic route is built ahead of time with no getStaticPaths, so Astro can't build it:\n  src\/pages\/\[\.\.\.slug\]\.astro: Its `prerender` is an expression[^\n]*\nSee https:\/\/nimbus-docs\.com\//u);
      return true;
    },
  );
});

test("a build error listing files --fix can and can't change says which the command covers", async (t) => {
  const integration = await setupIntegration(t, { default: "build" }, "build");
  await writeFile(
    path.join(integration.root, "astro.config.ts"),
    'import nimbus from "@cloudflare/nimbus-docs";\nexport default { output: "server", integrations: [nimbus({ site: "https://docs.example.com", title: "X", rendering: { default: "build" } })] };\n',
    "utf8",
  );
  const markdown = "src/pages/[...slug]/index.md.ts";
  await mkdir(path.join(integration.root, "src/pages/[...slug]"), { recursive: true });
  await writeFile(path.join(integration.root, "src/pages/[...slug].astro"), "---\nexport const prerender = import.meta.env.PROD;\n---\n", "utf8");
  await writeFile(
    path.join(integration.root, markdown),
    'import { markdownRoute } from "@cloudflare/nimbus-docs/agent-endpoints";\nexport const prerender = true;\nexport const { GET } = markdownRoute();\n',
    "utf8",
  );
  for (const component of ["src/pages/[...slug].astro", markdown])
    await integration.routeSetup({ route: { component, prerender: true } } as never);
  assert.throws(
    () => integration.routesResolved({ routes: resolvedRoutes("src/pages/[...slug].astro", markdown), logger: buildLogger } as never),
    /Dynamic routes are built ahead of time with no getStaticPaths[\s\S]*\nRun .*check --fix.* to add getStaticPaths to the other\.\n/u,
  );
});

test("the Astro hint about ignored getStaticPaths comes only with a file Astro warns about", async (t) => {
  const integration = await setupIntegration(t, { default: "request", collections: { docs: "request", blog: "request" } });
  const llmsFull = "src/pages/llms-full.txt.ts";
  await writeFile(
    path.join(integration.root, llmsFull),
    'import { llmsFullRoute } from "@cloudflare/nimbus-docs/agent-endpoints";\nexport const prerender = true;\nexport const { GET } = llmsFullRoute();\n',
    "utf8",
  );
  await integration.routeSetup({ route: { component: llmsFull, prerender: true } } as never);
  const warnings: string[] = [];
  integration.routesResolved({
    routes: resolvedRoutes(llmsFull),
    logger: { info() {}, warn: (m: string) => warnings.push(m), error() {}, debug() {} },
  } as never);
  assert.match(warnings[0] ?? "", /llms-full\.txt\.ts: file builds ahead of time/);
  assert.doesNotMatch(warnings[0] ?? "", /Astro may warn/);
});

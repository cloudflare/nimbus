import { defineConfig } from "vite-plus";
import { defineConfig as definePack } from "vite-plus/pack";

const editor = definePack({
  entry: { "review-editor": "src/_internal/review/editor/index.ts" },
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  sourcemap: false,
  dts: false,
  clean: false,
  deps: { alwaysBundle: [/^prosemirror-/], onlyBundle: false },
  outputOptions: {
    entryFileNames: "[name].js",
    banner: "/*! ProseMirror, orderedmap, rope-sequence, w3c-keyname: (c) Marijn Haverbeke and others, MIT License */",
  },
});

const main = definePack({
  entry: {
    index: "src/index.ts",
    runtime: "src/runtime.ts",
    "agent-endpoints": "src/agent-endpoints.ts",
    publication: "src/publication.ts",
    build: "src/build.ts",
    config: "src/config.ts",
    content: "src/content.ts",
    live: "src/live.ts",
    schemas: "src/schemas.ts",
    types: "src/types.ts",
    server: "src/server.ts",
    adapters: "src/adapters.ts",
    "site-parts": "src/site-parts.ts",
    client: "src/client/index.ts",
    markdown: "src/markdown/index.ts",
    og: "src/og.ts",
    react: "src/react/index.ts",
    api: "src/api/index.ts",
    "lib/pkgm": "src/lib/pkgm.ts",
    "cli/index": "src/cli/index.ts",
    "_internal/agent-discovery-route": "src/_internal/agent-discovery-route.ts",
    "_internal/coordinates-manifest-route": "src/_internal/coordinates-manifest-route.ts",
    "_internal/agent-api-catalog-route": "src/_internal/agent-api-catalog-route.ts",
    "_internal/mounted-markdown-route": "src/_internal/mounted-markdown-route.ts",
    "_internal/mounted-source-route": "src/_internal/mounted-source-route.ts",
    "_internal/mounted-llms-route": "src/_internal/mounted-llms-route.ts",
    "_internal/section-llms-full-route": "src/_internal/section-llms-full-route.ts",
    "_internal/agent-discovery-middleware": "src/_internal/agent-discovery-middleware.ts",
    "_internal/request-route-inventory":
      "src/_internal/request-route-inventory.ts",
    "_internal/version-switch-route": "src/_internal/version-switch-route.ts",
    "_internal/mcp/route": "src/_internal/mcp/route.ts",
    "_internal/try-it-route": "src/_internal/try-it-route.ts",
    "_internal/mcp/card-route": "src/_internal/mcp/card-route.ts",
    "_internal/git-last-updated": "src/_internal/git-last-updated.ts",
    "_internal/agent-endpoint-assets":
      "src/_internal/agent-endpoint-assets.ts",
    "_internal/api-loader": "src/_internal/api-loader.ts",
  },
  format: "esm",
  dts: true,
  clean: true,
  copy: [
    {
      from: "../../apps/www/src/content/docs/ai/docs-for-agents.mdx",
      rename: "docs-for-agents.md",
    },
  ],
  target: "node20",
  platform: "node",
  deps: {
    // Externals: virtual modules are resolved at runtime in the consumer's
    // Astro/Vite project, not at framework build time. React peer deps are
    // resolved by the consumer's bundler.
    neverBundle: [
      "astro:content",
      "astro:assets",
      "astro:config/client",
      "react",
      "react-dom",
      /^react\//,
      /^virtual:/,
      "@iconify/tools",
      "@iconify/utils",
      // Emit shiki types as imports (not inlined) so they dedupe against the
      // consumer's Astro `<Code>` — otherwise `astro check` breaks downstream.
      "@shikijs/types",
      "@shikijs/transformers",
      // Heavy OpenAPI parsers are optional peers, lazy-loaded by the `./api`
      // engine through a computed specifier. Kept external so a prose-only build
      // never resolves or bundles them.
      "@scalar/openapi-parser",
      // Share cards' renderer and rasterizer are optional peers, loaded by
      // `./og` on first use.
      "satori",
      "@resvg/resvg-js",
      // The MCP server SDK is an optional peer: only the injected /mcp route
      // imports it, and only a site with agents.mcp injects that route.
      /^@modelcontextprotocol\//,
    ],
    // Bundle the Markdown serializer and github-slugger
    // into dist so consuming projects don't gain new transitive deps. Their
    // logic is inlined into the published artifacts via `alwaysBundle`.
    // `github-slugger` is used by the `nimbus/duplicate-slug` pre-build check
    // to canonicalize entry IDs the same way Astro's content layer does; the
    // `mdast-util-*` serializers write generated Markdown.
    alwaysBundle: [
      "github-slugger",
      /^mdast-util-/,
    ],
    // Transitive deps of the `alwaysBundle` packages (e.g. `mdast-util-phrasing`,
    // `unist-util-*`) ride along into the bundle. tsdown surfaces this as a
    // warning by default and promotes it to a build failure when `CI=true`
    // (which Cloudflare Workers Builds, Pages, and most CIs set). Opting out
    // of `onlyBundle` matches what we actually want: transitive deps of the
    // explicit inlines also get inlined.
    onlyBundle: false,
  },
  outputOptions: {
    entryFileNames: "[name].js",
    chunkFileNames: "[name]-[hash].js",
    // Keep names that only chunks share out of the public entry points.
    minifyInternalExports: true,
    codeSplitting: {
      includeDependenciesRecursively: false,
      groups: [
        {
          name: "build-markdown",
          test: /(?:build-partials|default-markdown-processor|partial-headings|scan-code-langs|lint[\\/]parse|markdown[\\/]render)\.ts$/,
          priority: 10,
        },
      ],
    },
  },
});

export default defineConfig({
  pack: [main, editor],
  run: {
    tasks: {
      // Runs from the root, because `vp pack` stops when the current package has its own Vite. This one does.
      pack: { command: "vp pack --workspace packages/nimbus-docs", cwd: "../.." },
    },
  },
});

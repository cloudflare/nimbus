/**
 * Single source of truth for the drift policy between the fat starter
 * source and the thin shipped templates.
 *
 * `packages/nimbus-starter-source/` is the *fat* tree (every component,
 * dev-only routes, kitchen-sink demo content). The shipped templates
 * under `packages/create-nimbus-docs/template{,-empty}/` are *thin*
 * derived artifacts emitted by `packages/create-nimbus-docs/scripts/copy-template.mjs`.
 *
 * The generator reads this manifest and uses it to decide what to strip
 * (registry-only components, dev-only routes) and what to replace
 * (per-template content overrides).
 *
 * Written as `.mjs` (with JSDoc types) so both the plain-node generator
 * and the tsx-run registry generator can import it without ts-tooling
 * gymnastics.
 *
 * @typedef {Object} TemplateVariant
 * @property {string} contentDir Path under packages/nimbus-starter-source/
 *   whose contents replace src/content/docs/ for that variant.
 * @property {string[]} [excludePaths] Starter files (relative to the starter
 *   root) the variant doesn't ship, e.g. a page its content replaces.
 *
 * @typedef {Object} StarterManifest
 * @property {string[]} registryOnlyComponents UI slugs present in the
 *   fat tree but not shipped to users by default; installable via
 *   `nimbus-docs add <slug>`. Must align with the registry:ui entries
 *   in apps/www/registry/manifests.ts that are not in the day-1 set.
 * @property {string[]} registryOnlyPaths Path prefixes (relative to the
 *   starter root) present in the fat tree as registry source but stripped
 *   from shipped templates; delivered via `nimbus-docs add <slug>`.
 * @property {string[]} registryOnlyDependencies package.json dependency
 *   names that the fat tree needs (the kitchen-sink builds the registry
 *   source) but which are dead weight in shipped templates because the
 *   code that uses them lives under `registryOnlyPaths`. Stripped from the
 *   template package.json; re-added by the registry slug that ships the
 *   corresponding source via `nimbus-docs add <slug>`.
 * @property {string[]} devOnlyPaths Path prefixes (relative to the
 *   starter root) stripped from shipped templates. Use directory paths
 *   ending with "/" to filter whole trees.
 * @property {string[]} trackedRootFiles Root files every site keeps in the
 *   starter's shape. `nimbus-docs outdated` and `diff` compare them against
 *   upstream like `src/`; the CLI mirrors this list (a nimbus-docs test keeps
 *   them equal). Package-manager files and files the scaffolder rewrites
 *   (package.json, cloudflare.config.ts, wrangler.jsonc, nimbus.json, …) differ on every site and
 *   stay out; their changes ship as upgrade entries.
 * @property {string[]} declinedBuildScripts Dependency names whose install
 *   scripts the generator declines in the shipped template's
 *   pnpm-workspace.yaml (pnpm's build-scripts gate). Named exactly, never a
 *   blanket approval; both ship working prebuilds.
 * @property {{ components: string[], dependencies: Record<string, string> }} apiPart
 *   The API reference site part: registry components and peer pins.
 * @property {Record<string, TemplateVariant>} templates Per-template
 *   content overrides. Key = output dir name under create-nimbus-docs/
 *   (e.g. "template" → packages/create-nimbus-docs/template/).
 */

/** @type {StarterManifest} */
export const STARTER_MANIFEST = {
  registryOnlyComponents: [
    "accordion",
    "api-code-rail",
    "api-example",
    "api-field-row",
    "api-fields",
    "api-layout",
    "api-operations",
    "api-sidebar",
    "api-try-it",
    "code-group",
    "copy-prompt",
    "embed",
    "file-tree",
    "frame",
    "link-card",
    "popover",
    "version-switcher",
  ],

  // React diagram chrome ships via the `diagram` / `diagram-scene`
  // registry slugs (which also add the react deps), never in day-1
  // templates. The fat tree keeps it as the registry source.
  registryOnlyPaths: ["src/components/react/"],

  // React is only imported by the `src/components/react/` tree above (and
  // referenced inside a fenced example in components.mdx, which never
  // executes). With that tree stripped, these deps are dead weight in the
  // shipped template — the `diagram` registry slug re-adds them on install.
  registryOnlyDependencies: [
    "react",
    "react-dom",
    "@types/react",
    "@types/react-dom",
  ],

  // Add path prefixes here (ending with "/") to strip whole trees from
  // shipped templates while keeping them in the canonical kitchen-sink
  // dev tree. Nothing is currently dev-only.
  devOnlyPaths: [],

  // Root files upgrades track alongside src/. Every variant must ship each one.
  trackedRootFiles: ["AGENT.md", "CLAUDE.md", "tsconfig.json"],

  // Install scripts declined in shipped templates to clear pnpm's build-scripts
  // gate. Both ship prebuilds, so declining is strictly narrower than allowing.
  declinedBuildScripts: ["esbuild", "sharp"],

  // The API reference, a site part `create-nimbus-docs` adds (`--api`) or makes
  // the whole site (`--template api`). Its files live in `parts/`; the
  // generator ships them in each variant's `.nimbus-parts/`. `components` and
  // `dependencies` are the `api-layout` registry item's closure among the
  // registry-only components and its pinned peers (a www registry test keeps
  // them equal), installed and recorded as `add api-layout` would.
  apiPart: {
    components: ["api-code-rail", "api-field-row", "api-layout", "api-sidebar", "popover", "version-switcher"],
    dependencies: {
      "@scalar/openapi-parser": "0.28.12",
      "openapi-sampler": "1.7.4",
    },
  },

  templates: {
    template: {
      // The default template ships the starter content (a fill-in
      // Introduction and the Components page). Reusing src/content/docs/
      // keeps a single canonical copy; no override needed.
      contentDir: "src/content/docs/",
    },
    "template-empty": {
      contentDir: "templates/empty/content/docs/",
    },
  },
};

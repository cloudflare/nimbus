/**
 * Central registry manifest.
 *
 * Each entry describes a single installable item that the `nimbus-docs add` CLI
 * can deliver to a user's project. The generator script in
 * `apps/www/scripts/generate-registry.ts` reads this file plus the source
 * tree at `packages/nimbus-starter-source/src/` to emit:
 *
 *   - One `apps/www/public/registry/components/<slug>.json` per entry
 *     (file contents inlined byte-identical).
 *   - One `apps/www/public/registry/registry.json` index listing every slug.
 *
 * Output lives under `public/` so the Astro app at apps/www serves it as
 * static assets at `/registry/*`. The directory is gitignored and fully
 * derived.
 *
 * Conventions
 *
 *   - `type: "registry:ui"`  → installs to `src/components/ui/<slug>/`,
 *                              ships every file in the source directory.
 *   - `type: "registry:lib"` → installs one or more standalone files;
 *                              destination paths come from `paths`.
 *   - `registryDependencies` lists other slugs that must install first.
 *     The resolver walks these transitively.
 *   - `dependencies` lists npm packages the user's `package.json` needs.
 *
 * Adding a new component: add an entry here, then re-run
 *   `pnpm --filter @nimbus/www generate-registry`.
 */

export interface ComponentManifestEntry {
  type: "registry:ui";
  title: string;
  description: string;
  /** Other slugs this entry depends on. Walked transitively by the resolver. */
  registryDependencies?: string[];
  /** npm packages required by this entry. */
  dependencies?: string[];
  /** Next step shown after `add`, in place of the `components.ts` hint, for a
   *  component that isn't used from `.mdx`. */
  docs?: string;
}

export interface LibManifestEntry {
  type: "registry:lib";
  title: string;
  description: string;
  /**
   * Source paths inside `packages/nimbus-starter-source/src/`. Each becomes one entry in
   * the registry item's `files` array; the user receives them at the same
   * path relative to their own `src/`.
   */
  paths: string[];
  registryDependencies?: string[];
  dependencies?: string[];
}

export type ManifestEntry = ComponentManifestEntry | LibManifestEntry;

export const MANIFESTS = {
  // ---------------------------------------------------------------------------
  // Shared utilities
  // ---------------------------------------------------------------------------

  cn: {
    type: "registry:lib",
    title: "cn",
    description: "Tailwind-aware className merger built on clsx + tailwind-merge.",
    paths: ["lib/cn.ts"],
    dependencies: ["clsx", "tailwind-merge"],
  },

  shortcuts: {
    type: "registry:lib",
    title: "shortcuts",
    description:
      "The site's keyboard shortcuts in one file, src/lib/shortcuts.ts: change a key or set it to false to remove it. Ships the reader's switch that turns single-key shortcuts off (WCAG 2.1.4). An existing file is kept, so custom keys survive.",
    paths: [
      "lib/shortcuts.ts",
      "components/ui/shortcuts/ShortcutsToggle.astro",
      "components/ui/shortcuts/shortcuts-toggle.client.ts",
      "components/ui/shortcuts/index.ts",
    ],
    registryDependencies: ["cn", "switch"],
  },

  variants: {
    type: "registry:lib",
    title: "variants",
    description: "Turns a component's variant tables into one class function; Badge and Button pick their look with it.",
    paths: ["lib/variants.ts"],
    registryDependencies: ["cn"],
  },

  // Behavior primitives (mount, disclosure, tabs-controller, scroll-lock,
  // dom, ids) and the pkgm command translator ship as named exports from
  // the framework (`nimbus-docs/client`, `nimbus-docs/lib/pkgm`), not as
  // registry entries — every project already depends on the framework, so
  // components import them by name instead of installing copies.

  // ---------------------------------------------------------------------------
  // Components
  // ---------------------------------------------------------------------------

  accordion: {
    type: "registry:ui",
    title: "Accordion",
    description: "Vertically stacked collapsible sections.",
    registryDependencies: ["collapsible", "cn"],
  },

  aside: {
    type: "registry:ui",
    title: "Aside",
    description: "Generic boxed callout — note, tip, caution, or danger.",
    registryDependencies: ["cn"],
  },

  switch: {
    type: "registry:ui",
    title: "Switch",
    description: "On/off control: a role=\"switch\" button whose aria-checked holds the state; a click flips it and fires change.",
    registryDependencies: ["cn", "variants"],
  },

  badge: {
    type: "registry:ui",
    title: "Badge",
    description: "Small status / category pill.",
    registryDependencies: ["cn", "variants"],
  },

  banner: {
    type: "registry:ui",
    title: "Banner",
    description: "Site-wide dismissible announcement bar.",
    registryDependencies: ["cn"],
  },

  breadcrumbs: {
    type: "registry:ui",
    title: "Breadcrumbs",
    description: "Page-context navigation crumbs.",
    registryDependencies: ["cn"],
  },

  button: {
    type: "registry:ui",
    title: "Button",
    description:
      "Action trigger with variant/size/shape options. Owns the shared button/variants styling that LinkButton reuses.",
    registryDependencies: ["cn", "variants"],
  },

  card: {
    type: "registry:ui",
    title: "Card",
    description: "Generic content card with optional title and footer.",
    registryDependencies: ["cn"],
  },

  "card-grid": {
    type: "registry:ui",
    title: "CardGrid",
    description: "Responsive grid layout for cards.",
    registryDependencies: ["cn"],
  },

  code: {
    type: "registry:ui",
    title: "Code",
    description: "Inline / block code wrapper. Re-exports Astro's built-in <Code> (Shiki).",
    registryDependencies: ["cn"],
  },

  "code-group": {
    type: "registry:ui",
    title: "CodeGroup",
    description: "Tabbed group of code blocks.",
    registryDependencies: ["layer-card", "cn"],
  },

  collapsible: {
    type: "registry:ui",
    title: "Collapsible",
    description: "Headless show/hide primitive — building block for Accordion and Sidebar groups.",
    registryDependencies: ["cn"],
  },

  "copy-prompt": {
    type: "registry:ui",
    title: "CopyPrompt",
    description: "One-line prompt with a Copy prompt button, for pasting into an AI coding agent.",
    registryDependencies: ["button", "cn"],
  },

  dialog: {
    type: "registry:ui",
    title: "Dialog",
    description: "Modal dialog with focus-trap and body-scroll lock.",
    registryDependencies: ["cn"],
  },

  embed: {
    type: "registry:ui",
    title: "Embed",
    description: "Responsive iframe / video / external content wrapper.",
    registryDependencies: ["cn"],
  },

  "file-tree": {
    type: "registry:ui",
    title: "FileTree",
    description: "Render a directory tree as nested markup.",
    registryDependencies: ["cn"],
  },

  frame: {
    type: "registry:ui",
    title: "Frame",
    description: "Decorative outer frame for screenshots and demos.",
    registryDependencies: ["cn"],
  },

  "layer-card": {
    type: "registry:ui",
    title: "LayerCard",
    description: "Stacked-card container with sticky header. Base for CodeGroup and PackageManagers.",
    registryDependencies: ["cn"],
  },

  "link-button": {
    type: "registry:ui",
    title: "LinkButton",
    description: "Anchor styled as a button. Shares styling with Button via button/variants.",
    registryDependencies: ["button", "cn"],
  },

  "link-card": {
    type: "registry:ui",
    title: "LinkCard",
    description: "Card whose entire surface is a link.",
    registryDependencies: ["cn"],
  },

  "package-managers": {
    type: "registry:ui",
    title: "PackageManagers",
    description: "Tabbed install command block translated across npm / pnpm / yarn / bun.",
    registryDependencies: ["layer-card", "cn"],
  },

  "page-actions": {
    type: "registry:ui",
    title: "PageActions",
    description: "Inline page-header actions: copy the page as markdown, open the raw .md.",
    registryDependencies: ["cn"],
  },

  pagination: {
    type: "registry:ui",
    title: "Pagination",
    description: "Prev / next page navigation.",
    registryDependencies: ["cn", "shortcuts"],
  },

  popover: {
    type: "registry:ui",
    title: "Popover",
    description: "Floating panel anchored to a trigger element.",
    registryDependencies: ["cn"],
  },

  search: {
    type: "registry:ui",
    title: "Search",
    description: "Command-palette search dialog with a provider seam. Defaults to Pagefind.",
    registryDependencies: ["dialog", "cn", "shortcuts"],
    dependencies: ["pagefind"],
  },

  sidebar: {
    type: "registry:ui",
    title: "Sidebar",
    description: "Docs sidebar with nested groups and active-link tracking.",
    registryDependencies: ["badge", "collapsible", "cn", "shortcuts"],
  },

  steps: {
    type: "registry:ui",
    title: "Steps",
    description: "Numbered ordered-list with vertical connectors.",
    registryDependencies: ["cn"],
  },

  tabs: {
    type: "registry:ui",
    title: "Tabs",
    description: "Tabbed content panels (manual + synced modes via syncKey).",
    registryDependencies: ["cn"],
  },

  "theme-toggle": {
    type: "registry:ui",
    title: "ThemeToggle",
    description: "Light / dark theme switcher button.",
    registryDependencies: ["cn"],
  },

  "image-zoom": {
    type: "registry:ui",
    title: "ImageZoom",
    description: "Opens content images at full size in one native dialog. Render it once in the docs layout.",
    registryDependencies: [],
    docs: "Render <ImageZoom /> once in src/layouts/DocsLayout.astro, next to the other dialogs.",
  },

  toc: {
    type: "registry:ui",
    title: "TOC",
    description: "On-page table of contents with active-heading tracking.",
    registryDependencies: ["cn"],
  },

  "version-switcher": {
    type: "registry:ui",
    title: "VersionSwitcher",
    description:
      "Header dropdown for switching between docs versions. Reads `versions` from the Nimbus config, uses the build-time alternates table to land readers on the same logical page in the target version. Includes deprecation badge and hidden-version exclusion. Renders nothing when versioning is off or only one version is configured.",
    registryDependencies: ["popover", "cn"],
  },

  // ---------------------------------------------------------------------------
  // API reference (taste layer over `@cloudflare/nimbus-docs/api`'s view-model)
  // ---------------------------------------------------------------------------

  "api-field-row": {
    type: "registry:ui",
    title: "ApiFieldRow",
    description:
      "One `ApiFieldView` rendered recursively, plus a titled `ApiFieldList` group. Type links, required/nullable/deprecated flags, constraints/enum/default, nested children with omitted-count. Anchored by the field's coordinate id. Reads the view-model only.",
    registryDependencies: [],
  },

  "api-sidebar": {
    type: "registry:ui",
    title: "ApiSidebar",
    description:
      "Reference-collection nav rail over `ApiNav`. The docs sidebar rendered from API data: it composes the shared `SidebarGroupHeader`/`SidebarLink` atoms and adds a co-located, self-scoped method chip on operation leaves. The tree math (active/expanded) lives in `getApiNav`.",
    registryDependencies: ["sidebar", "collapsible", "cn"],
  },

  "api-code-rail": {
    type: "registry:ui",
    title: "ApiCodeRail",
    description:
      "An operation's code rail: a `LayerCard` of server-provided code samples with a synced language switcher, headed by the method chip (`ApiMethodChip`) and operation title, plus a status toggle that swaps between response examples. Reads an `ApiOperationPage`.",
    registryDependencies: ["api-sidebar", "layer-card", "cn"],
  },

  "api-try-it": {
    type: "registry:ui",
    title: "ApiTryIt",
    description:
      "Try it for API operation pages: a full-width button in the code rail (in the method's colour) that opens a panel to send the request, straight from the browser or through the site's proxy, with live code samples and the response. The page carries the button and the panel's stylesheet; the panel's script and the request plan load on click. Needs `tryIt` on the API entry and the api-layout's `try-it` slot.",
    registryDependencies: ["api-layout", "api-code-rail", "api-sidebar", "layer-card"],
    docs: "Set it up with `nimbus-docs add try-it`, which wires every API route and turns on `tryIt`. See https://nimbus-docs.com/api-reference/try-it/",
  },

  "api-layout": {
    type: "registry:ui",
    title: "ApiLayout",
    description:
      "Three-column reference shell (nav · content · code rail) composing ApiSidebar + ApiFieldRow + ApiCodeRail. Renders any `ApiPageProps` by kind; widths inherit the site's layout tokens.",
    registryDependencies: ["api-sidebar", "api-field-row", "api-code-rail", "badge", "banner", "breadcrumbs", "page-actions", "pagination", "layer-card", "toc", "version-switcher", "cn"],
    docs: "API pages are served by a route such as src/pages/<collection>/[...slug].astro. See https://nimbus-docs.com/api-reference/",
    // Optional peers of nimbus-docs's API engine, installed only when a site opts
    // into the reference
    dependencies: [
      "@scalar/openapi-parser@0.28.12",
      "openapi-sampler@1.7.4",
    ],
  },

  "api-example": {
    type: "registry:ui",
    title: "ApiExample",
    description:
      "An operation's request and response from the API reference, as code blocks in a guide: `<ApiExample coordinate=\"api:getDailyForecast\" />`. `example` picks a named request, `samples` picks languages and `response` picks response fields or hides the response with `false`. The language choice is shared with the reference's code rails; a long response peeks until opened.",
    registryDependencies: [],
    docs: "Register it in src/components.ts to use it in MDX. See https://nimbus-docs.com/api-reference/guide-components/",
  },

  "api-fields": {
    type: "registry:ui",
    title: "ApiFields",
    description:
      "Fields from the API reference as a table, in a guide: a parameter group, a request body, a response or an object field, `fields` keeping only the named ones. Each name links to its field; a union's options are grouped.",
    registryDependencies: [],
    docs: "Register it in src/components.ts to use it in MDX. See https://nimbus-docs.com/api-reference/guide-components/",
  },

  "api-operations": {
    type: "registry:ui",
    title: "ApiOperations",
    description:
      "A list of operations from the API reference, in a guide, rendered like the reference's own operation lists: `<ApiOperations coordinates={[\"api:getAlert\", \"api:listAlerts\"]} />`.",
    registryDependencies: ["api-layout"],
    docs: "Register it in src/components.ts to use it in MDX. See https://nimbus-docs.com/api-reference/guide-components/",
  },

  diagram: {
    type: "registry:lib",
    title: "Diagram UI",
    description:
      "React visual components for `nimbus-docs/react`'s headless <Diagram> wrapper: ActionBar, ActionButton (ghost + primary variants), ChipGroup, Tabs (uses useTabIndicator), DiagramControls (toolbar with status slot + pre-wired Play/Pause/Reset via useDiagram), DiagramDefs (shared SVG filter/marker defs), DiagramStage (bordered dotted-grid canvas + shared keyframes), CardBadge, DiagramDebug, DiagramPauseAll. Install when authoring interactive diagrams. Lifts as React, not Astro — kept paradigm-segregated under src/components/react/diagram/.",
    paths: [
      "components/react/diagram/CardBadge.tsx",
      "components/react/diagram/ActionBar.tsx",
      "components/react/diagram/ActionButton.tsx",
      "components/react/diagram/ChipGroup.tsx",
      "components/react/diagram/Tabs.tsx",
      "components/react/diagram/DiagramControls.tsx",
      "components/react/diagram/DiagramDefs.tsx",
      "components/react/diagram/DiagramDebug.tsx",
      "components/react/diagram/DiagramPauseAll.tsx",
      "components/react/diagram/DiagramStage.tsx",
      "components/react/diagram/index.ts",
    ],
    registryDependencies: ["cn"],
    dependencies: ["react", "react-dom", "@astrojs/react", "@types/react", "@types/react-dom"],
  },

  "diagram-scene": {
    type: "registry:lib",
    title: "Diagram scene",
    description:
      "Declarative card factory over `nimbus-docs/react`: author a diagram as data (phase steps, active-id table, edge specs) plus a CSS layout of labelled nodes. Measurement, edge routing, the SVG layer, and active-state styling are handled by the component — user-owned, restyle freely. `<Scene>` composes inside an existing <Diagram>; `createScene` wraps it into a standalone card. For pill-and-arrow diagrams; bespoke cards compose the hooks directly.",
    paths: ["components/react/diagram/scene.tsx"],
    registryDependencies: ["cn", "diagram"],
    dependencies: ["react", "react-dom", "@astrojs/react", "@types/react", "@types/react-dom"],
  },
} satisfies Record<string, ManifestEntry>;

export type RegistrySlug = keyof typeof MANIFESTS;

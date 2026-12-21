/**
 * Public type surface for `nimbus-docs/types`.
 */

/** Published resources exposed through virtual:nimbus/agent-capabilities. */
export interface AgentApiPublication {
  collection: string;
  version?: string;
  /** False for a non-default version; homepage headers link only defaults. Absent means default. */
  isDefault?: boolean;
  /** The HTML reference. */
  docsUrl: string;
  /** The reference's Markdown representation, when the version has one. */
  markdownUrl?: string;
  /** The published self-contained spec, when publishing is on and bundling succeeded. */
  spec?: { url: string; type: string };
}

export interface AgentCapabilities {
  search: "pagefind" | "unavailable";
  versions: string[];
  apis: AgentApiPublication[];
  homepageMarkdownUrl?: string;
  homepageDiscoverable?: boolean;
  llmsUrl?: string;
  /** The Agent Skills discovery index, when the site publishes skills. */
  skillsIndexUrl?: string;
  /** The remote MCP endpoint, when `agents.mcp` is on. Its Server Card is at `server-card` under it. */
  mcpUrl?: string;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface GeneratedMarkdownComponentRenderContext {
  name: string;
  attrs: Record<string, string | boolean>;
  children: string;
  base: string;
}

export interface GeneratedMarkdownComponentTransform {
  revision: string;
  render: (context: GeneratedMarkdownComponentRenderContext) => string;
}

export interface GeneratedMarkdownPartialResolver {
  revision: string;
  resolve: (attrs: { file: string; product: string | undefined }) => string;
}

/** @deprecated Use `MarkdownEndpointSurface` from `@cloudflare/nimbus-docs/agent-endpoints`. */
export type PreparedMarkdownSurface = "markdown" | "source";

/** @deprecated Use `MarkdownEndpointReference` from `@cloudflare/nimbus-docs/agent-endpoints`. */
export interface PreparedMarkdownReference {
  collection: string;
  id: string;
  surface: PreparedMarkdownSurface;
}

/** @deprecated Use `MarkdownEndpointPayload` from `@cloudflare/nimbus-docs/agent-endpoints`. */
export interface PreparedMarkdownArtifact extends PreparedMarkdownReference {
  digest: string;
  mediaType: string;
  body: string;
  content: string;
}

/** @deprecated Use `LlmsEndpointReference` from `@cloudflare/nimbus-docs/agent-endpoints`. */
export type PreparedLlmsReference =
  | { scope: "site"; surface: "index" | "full" }
  | { scope: "section"; surface: "index"; section: string };

/** @deprecated Use `LlmsEndpointPayload` from `@cloudflare/nimbus-docs/agent-endpoints`. */
export type PreparedLlmsArtifact = PreparedLlmsReference & {
  digest: string;
  mediaType: string;
  body: string;
};

export interface NimbusConfig {
  /** Canonical site URL, e.g. `https://docs.example.com`. */
  site: string;
  title: string;
  description?: string;
  locale?: string;
  /** Label for the "Home" breadcrumb / root link. */
  homeLabel?: string;
  /** Repo URL for header link. `null` to hide. */
  github?: string | null;
  /** Edit-link URL pattern. `{path}` is replaced with the doc's repo path. */
  editPattern?: string | null;
  /**
   * Site-wide social/OG fallback image. Site-relative (e.g. `/og.png`) or
   * absolute URL. Used when a page doesn't supply its own `socialImage`
   * (via frontmatter or a build-time-generated card).
   */
  socialImage?: string;
  /** Alt text for `socialImage`. Applied to og:image:alt + twitter:image:alt. */
  socialImageAlt?: string;
  /** Site-wide head elements (meta, link, script, style). */
  head?: HeadElement[];
  sidebar?: SidebarConfig;
  /**
   * Site-wide chrome toggles. Both fields default to `true` (render).
   * Per-page frontmatter (`sidebar: false`, `tableOfContents: false`) can
   * override the site-wide default in the "off" direction. Merge is AND:
   * chrome renders only when BOTH the site-wide flag AND the per-page
   * field agree. There is no per-page opt-in to override a site-wide
   * `false` — if you've turned a column off site-wide, it stays off.
   */
  features?: FeaturesConfig;
  /**
   * Search backend. Absent means Pagefind. `false` disables framework search
   * plumbing. `{ provider: "custom" }` lets user code render a search UI
   * without running Pagefind at build time.
   */
  search?: SearchConfig | false;
  /**
   * Versioned-docs manifest. Absent means the site is unversioned (the
   * default; no behavior change). When set, declares:
   *
   *   - `current` — label for the primary `docs` collection (e.g. `"v3"`).
   *     The current version's content lives in `src/content/docs/`; this
   *     field is the *name* used in URLs / UI / sidebar — there is no
   *     `docs-v3` collection.
   *   - `others` — label list for non-current versions. Each entry `<slug>`
   *     must correspond to a registered Astro collection named
   *     `docs-<slug>` (e.g. `"v2"` → collection `docs-v2` at
   *     `src/content/docs-v2/`). Order is preserved; the picker and any
   *     ordered enumeration will use it as-is.
   *   - `deprecated` — subset of `others` that should render deprecation
   *     UX (banner + sidebar badge + search demotion). Default `[]`.
   *   - `hidden` — subset of `others` that should be URL-reachable but
   *     omitted from the picker, search index, and any other surface that
   *     enumerates "all versions." Default `[]`.
   *
   * The framework ships the data layer; the starter renders the picker UI,
   * cross-version `<link rel="alternate">`, canonical pointers, and
   * deprecation banners.
   */
  versions?: VersionsConfig;
  /**
   * OpenAPI reference specs to mount as routed content collections. Each
   * entry is the **single source of truth** for one spec: `content.config.ts`
   * imports this list and maps it through `apiCollection()`, and the render
   * side reads it back to re-derive the model. Absent means no API reference.
   *
   * `spec` is a **local file path** (resolved from the project root), a
   * file in a declared source (a git repository, or a URL), or an **inline
   * OpenAPI object**. A URL is never read directly: declare it in `sources`,
   * where `integrity` pins it.
   */
  api?: ApiSpec[];
  /**
   * Git repositories, and single files fetched by URL, that this site reads
   * at build time, by name. A collection reads a repository with
   * `docsCollection({ source: "<name>" })`; an API spec reads a file in one
   * with `api[].spec: { source: "<name>", path }`, or a URL source with
   * `{ source: "<name>" }`. Each resolves before content sync to a snapshot
   * under `.nimbus/sources/`: a pinned commit or `integrity` is fetched once
   * and reused with no network call; a branch, tag or unpinned URL is
   * checked at every build. The name: lowercase letters, digits, dashes.
   */
  sources?: Record<string, ContentSource | UrlContentSource>;
  /**
   * Remote API references this site only *cites* — it does not build or publish
   * them. Each entry names a `collection` and points at another Nimbus site's
   * published `coordinates.json` (the {@link NimbusConfig.api} half emits one at
   * `/nimbus-api/coordinates.json`). Its coordinates fold into the citation
   * citation index so a guide can write `api.ref:<collection>:<coordinate>` for an
   * API defined in a different repo.
   *
   * Ingestion is best-effort: an unreachable or malformed manifest is warned and
   * skipped, and citations into it degrade to `#` — a remote going offline never
   * wedges this site's build (unlike a broken *local* citation, which fails).
   */
  apiReferences?: ApiReference[];
  /**
   * Where each routed collection renders. Omit to preserve the all-build
   * default. Overrides are collection names, not URL patterns or API versions.
   */
  rendering?: RenderingConfig;
  /**
   * Agent-facing services the site runs, and what it publishes for agents.
   *
   *   - `mcp` — serve a remote MCP server at `/mcp` from the site's own
   *     server, with `get_page` and `list_pages` over the published
   *     Markdown. Needs a server adapter and the
   *     `@modelcontextprotocol/server` package in the project.
   *   - `discovery` — `false` leaves the origin root's discovery files to
   *     the site that owns it, on a domain shared with other sites.
   */
  agents?: AgentsConfig;
  /**
   * Review mode in `astro dev`: edit the rendered page and the change is
   * written into its Markdown source. Never part of `astro build`.
   */
  review?: ReviewConfig;
}

export interface ReviewConfig {
  /** Default `true`. `false` removes the review script and its dev endpoints. */
  enabled?: boolean;
  /**
   * Keys that toggle review mode, like `"Mod+Shift+E"` (the default; `Mod` is
   * ⌘ on macOS and Ctrl elsewhere). `false` leaves only the Review button.
   */
  shortcut?: string | false;
}

export interface AgentsConfig {
  /** Serve a remote MCP server at `/mcp`. Default `false`. */
  mcp?: boolean;
  /**
   * Origin-root discovery: `/.well-known/{ard.json, ai-catalog.json, api-catalog}`
   * and the homepage `rel="ard"` / `rel="api-catalog"` links. Default `true`.
   * `false`: none of these; your own `.well-known` files are kept.
   * `llms.txt`, Markdown links, skills and MCP are unaffected.
   */
  discovery?: boolean;
}

export type RenderingMode = "build" | "request";

export interface RenderingConfig {
  /** Mode for canonical collection routes without an explicit override. */
  default?: RenderingMode;
  /** Per-collection overrides keyed by registered Astro collection name. */
  collections?: Record<string, RenderingMode>;
}

/**
 * The published coordinate index: the cross-repo citation contract a Nimbus
 * site serves at `/nimbus-api/coordinates.json` (Nimbus serves the route; a
 * project file at that path overrides it), and a consumer reads through
 * {@link NimbusConfig.apiReferences}. It is small and rebuilt on every build:
 * it names each version's {@link CoordinateDocument} and says where that
 * version's pages are served today. Bump `version` only on a breaking read
 * change.
 */
export interface CoordinatesManifest {
  version: 3;
  collections: Record<string, {
    /** The family-default version id, or null for an unversioned collection. */
    defaultVersion: string | null;
    /** One entry per published version; an unversioned collection has one, with `version: null`. */
    versions: CoordinateManifestVersion[];
  }>;
}

export interface CoordinateManifestVersion {
  version: string | null;
  /** The version's document, relative to the index's own URL. Never leaves its folder. */
  file: string;
  /** `sha256-<base64>` of the document's bytes. */
  hash: string;
  /** The path the version's pages mount under today, without a trailing slash. */
  path: string;
  /** The version's query string today (`?version=v1`), or empty. */
  query: string;
  /** The version's page index, relative to the index's own URL: the data its operation pages render from. */
  pages?: string;
}

/** null: no fragment; 0: the fragment is the coordinate; string: the exact fragment. */
export type CoordinateMarker = null | 0 | string;

/**
 * A page: its slug under the version's path, its own coordinate, and the
 * coordinates that extend it. Each key is what follows the page's coordinate,
 * as a literal string starting with `.`; it is never split or interpreted.
 */
export type CoordinateDocumentPage = [
  slug: string,
  coordinate: string,
  entries: Record<string, CoordinateMarker>,
];

/**
 * One version's coordinates. Version-neutral: it holds slugs and anchors,
 * never URLs, so it doesn't change when another version becomes the default.
 */
export interface CoordinateDocument {
  version: 3;
  pages: CoordinateDocumentPage[];
  /** Coordinates that don't extend their page's own, whole. */
  other?: Record<string, [slug: string, marker: CoordinateMarker]>;
}

/**
 * One remote coordinate manifest this site cites but does not own. See
 * {@link NimbusConfig.apiReferences}.
 */
export interface ApiReference {
  /**
   * The collection name used in citations here. **Must match the collection key
   * the remote site publishes** in its `coordinates.json` — it is both the
   * citation namespace (`api.ref:<collection>:…`) and the lookup key into the
   * fetched manifest.
   */
  collection: string;
  /**
   * The remote index: an `https:` URL fetched at build, or a local file path
   * (relative to the project root) for a checked-in copy. The index is the
   * `coordinates.json` this framework publishes; each version's document is
   * read from beside it.
   */
  manifest: string;
  /**
   * The versions cited here besides the remote's default, which is always
   * read. A citation to a version not listed fails with the fix.
   */
  versions?: string[];
  /**
   * Absolute origin (e.g. `https://api.example.com`) prepended to the manifest's
   * site-absolute paths, so cross-repo citations resolve to fully-qualified
   * URLs. Omit when the remote site shares this origin.
   */
  origin?: string;
}

/**
 * An opt-in, explicitly versioned route convention for a collection's generated
 * pages. `resource-action-v1` derives concise `<resource>/<action>` slugs from the OpenAPI
 * path (see the API route convention docs); the `operationId` stays the
 * permanent coordinate. `resource-action-v2` derives the same operation slugs
 * and also routes tag pages at lowercase kebab-case URLs (`tags/user-management`).
 * Existing collections omit `routes` and keep today's `operationId`-based URLs
 * unchanged.
 */
export interface ApiRoutePolicy {
  /** The convention name. Its rules are frozen; a change ships as a new name. */
  convention: "resource-action-v1" | "resource-action-v2";
  /**
   * Base path prefixes stripped (whole-segment, longest-match, case-sensitive)
   * before classification, e.g. `["/v1"]` so `/v1/charges` derives `charges/…`.
   */
  stripPathPrefixes?: string[];
  /**
   * `operationId` → complete collection-relative slug. An override bypasses
   * automatic derivation entirely — the escape hatch for ambiguous APIs,
   * intentional vocabulary, and already-published routes.
   */
  operations?: Record<string, string>;
  /**
   * Where tag pages live under `resource-action-v2`. `"flat"` (default) is
   * `tags/<segment>`. `"hierarchical"` follows the tag hierarchy (`tag.parent`,
   * `x-tagGroups`): a tag `devices` under `zero-trust` is served at
   * `zero-trust/devices`. A tag whose segment starts with its parent's
   * (`zero-trust-devices`) drops that prefix. Coordinates do not change.
   */
  sections?: "flat" | "hierarchical";
  /**
   * Tag name → its own URL segment (one lowercase kebab-case segment), replacing
   * the derived one. How a tag named like a reserved segment (`tags`) gets a URL.
   */
  tagSegments?: Record<string, string>;
}

/**
 * A git repository whose files the site reads at build time. Declared by name
 * in {@link NimbusConfig.sources}.
 */
export interface ContentSource {
  /**
   * Anything `git clone` accepts: an https or ssh URL, or a local path
   * (relative to the project root). Never a credential: a URL with a token
   * or password in it is refused. Give credentials to git instead (a
   * credential helper, an SSH key, or `http.<url>.extraHeader` in CI).
   */
  repo: string;
  /**
   * A 40-character commit, or a branch or tag name. A commit is fetched once
   * and reused; a branch or tag is resolved at every build, so pages can
   * change under it (`nimbus-docs check` reports it as floating). Template it
   * for previews: `process.env.SDK_DOCS_REF ?? "<commit>"`.
   */
  ref: string;
  /**
   * Folder inside the repository to check out, relative to its root. `""`
   * (the default) is the whole repository. Collections read inside it.
   */
  path?: string;
  /**
   * Edit-link pattern for pages read from this source, used by `getEditUrl`.
   * `{path}` is the file's repository-relative path and `{ref}` is `ref` as
   * written here. Without it, pages from this source get no edit link.
   * Example: `"https://github.com/acme/sdk/edit/{ref}/{path}"`.
   */
  editPattern?: string;
}

/**
 * One file fetched over HTTP at build time, such as an OpenAPI spec published
 * as a release asset. Declared by name in {@link NimbusConfig.sources}; an
 * `api[].spec` reads it as `{ source: "<name>" }`.
 */
export interface UrlContentSource {
  /**
   * An `https` URL (`http` only for `localhost`). Redirects are followed.
   * Never a credential: a URL with a user or password is refused, and
   * messages leave out its query string.
   */
  url: string;
  /**
   * The file's digest, as `sha256-<base64>` (the Subresource Integrity
   * format). With it, the file is fetched once and reused with no network
   * call, and a file that doesn't match fails the build. Without it, the
   * source floats: each build asks the server whether the file changed
   * (`ETag`, else `Last-Modified`), and `nimbus-docs check` reports it.
   */
  integrity?: string;
}

/**
 * What the page bundle (`virtual:nimbus/config`) carries of a content source:
 * the inputs of `getEditUrl`, never `repo` or `path`.
 */
export type RuntimeContentSource = Pick<ContentSource, "ref" | "editPattern">;

/** The Nimbus config as the runtime helpers read it: `sources` reduced to {@link RuntimeContentSource}. */
export type RuntimeNimbusConfig = Omit<NimbusConfig, "sources"> & {
  sources?: Record<string, RuntimeContentSource>;
};

/**
 * An `api[].spec` that lives in a declared content source. A type alias, not
 * an interface, so it stays assignable where the inline-object form is.
 */
export type ApiSpecSource = {
  /** A key of {@link NimbusConfig.sources}. */
  source: string;
  /**
   * The spec file, relative to the repository root, inside the source's
   * `path`. Omitted for a URL source, which is the file.
   */
  path?: string;
};

/**
 * Prepares an API spec before Nimbus reads it: gets the parsed document and
 * returns the one Nimbus renders. Set per collection in the integration's
 * `api` option. It runs in Node once per spec (each version of a family) on
 * every build, dev start and `astro sync`, never at request time.
 */
export type ApiSpecTransform = (
  document: Record<string, unknown>,
  context: {
    /** The `api` entry's collection. */
    collection: string;
    /** The configured version id, or `null` for an entry without `versions`. */
    version: string | null;
  },
) => Record<string, unknown> | Promise<Record<string, unknown>>;

/**
 * One OpenAPI reference spec, mounted as a content collection named
 * `collection` at `/<collection>`. Declared once in the Nimbus config's `api`
 * array and registered in `src/content.config.ts` with `apiCollection()`.
 *
 * For a single, unversioned reference, set `spec`. For a **version family**,
 * set `versions` instead: the default version mounts at `/<collection>` and
 * every other version mounts at `/<collection>/<version>`. Provide exactly one
 * of `spec` or `versions`.
 */
export interface ApiSpec {
  /** Collection name + base URL prefix, e.g. `"api"` → routes under `/api`. */
  collection: string;
  /**
   * Local file path (relative to the project root), a declared content
   * source (`{ source, path }` for a file in a repository, `{ source }` for a
   * URL source), or an inline OpenAPI document object. Omit when `versions`
   * is set.
   */
  spec?: string | ApiSpecSource | Record<string, unknown>;
  /** Human label for build diagnostics (falls back to `collection`). */
  label?: string;
  /**
   * Declares this collection as a version family. Pages are linked across
   * versions by shared operation coordinate (same `operationId` ⇒ same logical
   * page). Provide exactly one of `spec` or `versions`.
   */
  versions?: ApiVersionSpec[];
  /**
   * Where a version sits in URLs. `{ in: "path" }` (the default) mounts each
   * non-default version at `/<collection>/<version>`. `{ in: "query" }` gives
   * every operation one URL: `/<collection>/<slug>` with the version in
   * `?version=<id>` (`param` renames it) — absent means the default, unknown
   * or repeated is a 404, and a hidden version's pages are reachable only by
   * query. Query URLs require `versions` and the family's effective rendering
   * mode to be `"request"`: a static site serves the same file whatever the
   * query says. Links using 0.17's `?api-version=` redirect to the configured
   * parameter.
   */
  versionUrl?: ApiVersionUrl;
  /**
   * Require every operation to declare a stable `operationId`. When `false` (the
   * default), an operation missing one warns and falls back to a path-derived
   * coordinate so the spec still renders; that coordinate moves if the method,
   * path, or a path parameter changes. Set `true` for specs you own to make the
   * missing case a build error. A coordinate/URL collision is always fatal.
   */
  requireOperationId?: boolean;
  /** Code sample policy. Applies to every version of a family. */
  samples?: ApiSamples;
  /**
   * Let readers send requests from this API's pages with the `api-try-it`
   * panel. `true` turns it on with the defaults; an object loosens them.
   * Applies to every version of a family. Default off: pages are unchanged.
   *
   * On an adapter that serves on-request routes, requests can also go through
   * the site's own proxy at `/_nimbus/try`, for APIs that don't answer browser
   * (CORS) requests. Set `proxy: false` to send directly from the browser only.
   */
  tryIt?: boolean | ApiTryIt;
  /**
   * OpenAPI specification extensions (`x-*` fields) to keep, by name, such as
   * `["x-acme-plans"]`. Each listed field's value is copied unchanged onto the
   * operation or field that declares it (`page.extensions`,
   * `field.extensions`), for your own components to render. Nimbus renders
   * nothing from them. A version can set its own list. Declare value types by
   * augmenting {@link ApiExtensions}.
   */
  extensions?: string[];
  /**
   * Publish this collection's spec as one self-contained JSON file at
   * `/<collection>/openapi.json` (each version at its own mount path) and
   * list it in the API catalog. Default `true`. A version can override it.
   * Opting out keeps the catalog entry with documentation links only.
   */
  publishSpec?: boolean;
  /**
   * List this API in the published coordinate manifest
   * (`/nimbus-api/coordinates.json`), which other sites read to cite it through
   * `apiReferences`. Default `true`. Applies to every version. This site's own
   * `api.ref:` citations work either way.
   */
  publishCoordinates?: boolean;
  /**
   * Publish each operation's data beside the coordinates, so other sites can show
   * it in `ApiFields`, `ApiExample` and `ApiOperations`. Default `true` when
   * `publishCoordinates` is. With `bundle: true`, `publishSpec: false` turns it off
   * too; with `bundle: false` the data is already deployed. Applies to every version.
   */
  publishPages?: boolean;
  /**
   * Bundle this API's page data into the server. Default `true`.
   *
   * Set `false` for a large API or one that keeps many versions: its pages
   * are then stored as static assets beside the site and read on request, so
   * the server bundle stays small however many versions you add. Requires the
   * collection to render on request (`rendering`) and the Cloudflare or Node
   * adapter. Search, `llms.txt`, the sitemap and Markdown versions then cover
   * the default version only; older versions stay readable as HTML.
   */
  bundle?: boolean;
  /**
   * Publish a page for each `components/schemas` entry, at
   * `/<collection>/schemas/<Name>`. Default `false`. Applies to every version
   * of a family.
   *
   * By default, types show only inline: schemas shape operation pages (fields,
   * union previews) but get no page, Markdown file, sitemap or search entry, or
   * citation coordinate, type names render as text, and a citation to a schema
   * fails the build. Set `true` to publish schema pages, link type names to
   * them, and make schemas citable.
   */
  schemaPages?: boolean;
  /**
   * Route convention for this collection's pages. Omit to keep the default
   * `operationId`-based URLs. For a version family, set `routes` on each
   * {@link ApiVersionSpec} instead — a family-level policy is rejected, since
   * there is no implicit family/version merge.
   */
  routes?: ApiRoutePolicy;
  /**
   * How much of the API navigation each page includes. Applies to every
   * version of a family.
   *
   * - `"full"` (default): every page includes the whole tree.
   * - `"on-demand"`: a page includes the top-level items plus its own branch.
   *   A collapsed group links to its page, and with JavaScript it opens in
   *   place, loading its rows from that page's sidebar.
   *
   * Use `"on-demand"` for large APIs, where the full tree dominates page size.
   */
  sidebar?: ApiSidebarMode;
}

/**
 * The value types of your API's `x-*` extensions, keyed by name. Empty by
 * default, so every value is a plain JSON value. Declare your own once, in a
 * file of its own such as `src/nimbus-api.d.ts`:
 *
 * ```ts
 * export {};
 *
 * declare module "@cloudflare/nimbus-docs/types" {
 *   interface ApiExtensions {
 *     "x-acme-plans": string[];
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- empty until a site augments it
export interface ApiExtensions {}

/** A JSON value, as an `x-*` extension holds. */
export type ApiJsonValue =
  | string
  | number
  | boolean
  | null
  | ApiJsonValue[]
  | { [key: string]: ApiJsonValue };

/** The listed `x-*` values an operation or field declares: the types you
 *  declared in {@link ApiExtensions}, and JSON for any other name. */
export type ApiExtensionValues = { [K in keyof ApiExtensions]?: ApiExtensions[K] } & Record<string, ApiJsonValue>;

/** Try it's settings for one API. Each loosens a conservative default. See {@link ApiSpec.tryIt}. */
export interface ApiTryIt {
  /**
   * `"spec"` (default): requests go to the spec's servers. `"editable"`: the
   * reader may enter another origin (direct: any; through the proxy: one it
   * allows). The spec server's path is always kept.
   */
  servers?: "spec" | "editable";
  /**
   * Whether direct requests carry the browser's cookies for the API.
   * `"omit"` (default) or `"include"`, for an API on the docs' own site that
   * uses a session cookie. With `"include"`, direct is the default delivery.
   * The proxy never carries browser cookies.
   */
  credentials?: "omit" | "include";
  /**
   * A public test key the API key and bearer token fields start with, so a
   * reader can send at once. It is published with each operation's request
   * plan: never a secret.
   */
  testKey?: string;
  /** Bounds on both delivery modes. Host limits still apply on top. */
  limits?: {
    /** Seconds for the whole exchange, body included. Default 30. */
    timeout?: number;
    /** Bytes of response body kept. Default 2,000,000. */
    responseBytes?: number;
    /** Bytes of request body sent. Default 4,000,000. */
    uploadBytes?: number;
  };
  /**
   * The site's proxy route for this API: on by default wherever the site
   * serves on-request routes. `false` turns it off. `extraOrigins` adds
   * origins it may reach beyond the spec's servers; one leading wildcard label
   * is allowed (`https://*.api.example.com`), never a bare `*`.
   */
  proxy?: boolean | { extraOrigins?: string[] };
}

/** A language Nimbus generates code samples for. */
export type ApiSampleLang = "curl" | "typescript" | "python";

/** Code sample policy for one API collection. See {@link ApiSpec.samples}. */
export interface ApiSamples {
  /**
   * Languages Nimbus generates samples in, on every operation. Default: all
   * three. `[]` generates none, so operations show only authored samples.
   */
  generate?: ApiSampleLang[];
  /**
   * Generated languages kept when an operation has authored `x-codeSamples`.
   * They follow the authored samples; an authored sample in the same language
   * replaces the generated one. Each must also be in `generate`. Default `[]`:
   * authored samples replace all generated ones.
   */
  keepGenerated?: ApiSampleLang[];
}

/** How much of the API navigation each page includes. See {@link ApiSpec.sidebar}. */
export type ApiSidebarMode = "full" | "on-demand";

/** Maturity/deprecation status for one API version. */
export type ApiVersionStatus = "ga" | "beta" | "deprecated";

/** Where an API family's version sits in its URLs. */
export type ApiVersionUrl =
  | { in: "path" }
  | {
      in: "query";
      /** The query parameter. Default `"version"`. */
      param?: string;
    };

/**
 * One version within an {@link ApiSpec} family. Each version parses its own
 * OpenAPI document. The default version owns the bare `/<collection>` URL and
 * is the canonical target for cross-version links; others mount under
 * `/<collection>/<version>`.
 */
export interface ApiVersionSpec {
  /**
   * Version id — lowercase letters, digits, and dashes. Becomes the URL
   * segment for non-default versions and the default picker label. Permanent
   * once shipped (it becomes part of every non-default URL).
   */
  version: string;
  /**
   * Local file path (relative to the project root), a declared content
   * source (`{ source, path }`, or `{ source }` for a URL source), or an
   * inline OpenAPI object.
   */
  spec: string | ApiSpecSource | Record<string, unknown>;
  /**
   * Marks the family default — mounts at the bare `/<collection>` and is the
   * canonical target for cross-version links. At most one version may set this;
   * if none do, the first entry is the default. The default cannot be `hidden`.
   */
  default?: boolean;
  /** Maturity status. `deprecated` renders a banner on every page in the version. */
  status?: ApiVersionStatus;
  /**
   * Hidden versions stay reachable by direct URL but are omitted from the
   * picker, search, and sitemap, and marked `noindex`. The default version
   * cannot be hidden.
   */
  hidden?: boolean;
  /** Display label override for the picker (defaults to `version`). */
  label?: string;
  /** Override the family's {@link ApiSpec.publishSpec} for this version. */
  publishSpec?: boolean;
  /** Replace the family's {@link ApiSpec.extensions} list for this version. */
  extensions?: string[];
  /**
   * Route convention for this version's pages. Each version carries its own
   * policy; a shared route map may be imported into several versions, but every
   * override key is validated against the concrete version receiving it.
   */
   routes?: ApiRoutePolicy;
}

/**
 * Resolved versions manifest. See `NimbusConfig.versions` for field meanings.
 */
export interface VersionsConfig {
  current: string;
  others: string[];
  deprecated?: string[];
  hidden?: string[];
}

/**
 * Return shape for `getVersions()`. Normalises optional fields to empty
 * arrays so consumers don't branch on `undefined`. `all` is `[current,
 * ...others]` in manifest order, useful for picker enumeration.
 */
export interface ResolvedVersions {
  current: string;
  others: string[];
  deprecated: string[];
  hidden: string[];
  all: string[];
}

/**
 * A single page in the cross-version alternates graph. Returned by
 * `getVersionAlternates()` as part of each entry's record.
 */
export interface VersionPageRef {
  /** Astro collection ID — `"docs"` or `"docs-<slug>"`. */
  collection: string;
  /** Version slug — `current` for `docs`, the suffix for `docs-<v>`. */
  version: string;
  /** Page slug (entry.id) within the collection. */
  slug: string;
  /**
   * Resolved URL path under the site, browser-href form: leading slash
   * and a trailing slash on HTML document routes (`/v1/foo/`). Consumers
   * (`<link rel="alternate">`, `<link rel="canonical">`, version picker)
   * render this directly into `<a href>` / `<link href>`.
   */
  url: string;
}

/**
 * Per-page record in the alternates table. `self` describes the entry
 * being looked up; `alternates` lists every other entry in the same
 * SEO-equivalence class; `canonical` points at the current-version
 * sibling when one exists and isn't `self`.
 */
export interface VersionAlternateRecord {
  self: VersionPageRef;
  alternates: VersionPageRef[];
  canonical: VersionPageRef | null;
}

/** Build-time alternates table indexed by `${collection}:${entryId}`. */
export type VersionAlternatesTable = Record<string, VersionAlternateRecord>;

/**
 * Versioning status for a single page's collection. Returned by
 * `getVersionStatus()`. Drives the deprecation banner, Pagefind
 * facet filters, and hidden-version exclusion in the layout.
 *
 * Fields:
 *   - `version` — the version slug this page belongs to (`current` for
 *     `docs`, `v1`/`v2`/… for `docs-<slug>`).
 *   - `isCurrent` — true when `version === versions.current`.
 *   - `isDeprecated` — true when `version` is listed in `versions.deprecated`.
 *     Triggers the deprecation banner + Pagefind `status:deprecated` filter.
 *   - `isHidden` — true when `version` is listed in `versions.hidden`.
 *     Hidden versions are URL-reachable but excluded from search and
 *     any picker/listing surface.
 */
export interface VersionStatus {
  version: string;
  isCurrent: boolean;
  isDeprecated: boolean;
  isHidden: boolean;
}

/**
 * Site-wide chrome toggles. Each field is a kill switch for one
 * piece of the docs layout that the user might want hidden everywhere.
 * Per-page frontmatter (`sidebar: false`, `tableOfContents: false`) can
 * additionally turn a column off for individual pages even when the
 * site-wide flag is `true`.
 *
 * Kept intentionally narrow — fields here exist because they need to
 * thread through layout + header + mobile dialog (non-trivial to remove
 * by user-side edits alone). Everything else that "could be a feature
 * flag" is instead handled by editing user-owned files (delete the
 * `<Pagination />` from `DocsLayout.astro`, drop `editPattern` to hide
 * edit links, etc.).
 */
export interface FeaturesConfig {
  /** Render the sidebar column site-wide. Default `true`. */
  sidebar?: boolean;
  /** Render the table-of-contents column site-wide. Default `true`. */
  tableOfContents?: boolean;
}

export interface SearchConfig {
  provider?: "pagefind" | "custom";
}

export interface SearchResult {
  /** Page title — shown as the primary result text. */
  title: string;
  /** Destination URL. */
  url: string;
  /** Excerpt with optional highlight markup. Providers should sanitize HTML. */
  snippet?: string;
  /** Heading-level matches within the page. */
  subResults?: { title: string; url: string }[];
}

export interface SearchProvider {
  /** Optional lazy setup hook, called before the first search. */
  init?(): Promise<void>;
  search(query: string, opts?: { signal?: AbortSignal }): Promise<SearchResult[]>;
}

export interface HeadElement {
  tag: "meta" | "link" | "script" | "style" | "title" | "noscript" | "base";
  attrs?: Record<string, string>;
  content?: string;
}

export interface SidebarConfig {
  items?: SidebarConfigItem[];
  /**
   * How the sidebar rail filters the tree on each page.
   *
   * - `"full"` (default) — show the entire tree on every page. Best for
   *   small / flat sites; pairs naturally with the header section-tab
   *   strip when one exists.
   * - `"section"` — scope to the current top-level section. Best for
   *   large sites where the full rail would overflow; cross-section nav
   *   must come from the header tabs.
   *
   * @default "full"
   */
  scope?: "full" | "section";
  /**
   * Isolate the rail below the top-level section, so a sub-path becomes its
   * own rail. `boundaries` is a list of segment globs (`*` matches one
   * segment); a page under a matched boundary has its rail descended to the
   * group covering that prefix. Matching is by descendant href, so it works
   * for index-less folders. Pairs with `scope: "section"`; a non-matching
   * page is unaffected.
   *
   * @example { boundaries: ["guides/*"] }
   */
  isolate?: { boundaries: string[] };
  /**
   * Collapse every autogenerated group by default. When `true`, all
   * groups in the sidebar render closed initially; the group that
   * contains the current page still opens automatically (the
   * active-descendant check in `SidebarGroup.astro` wins over the
   * default). When omitted or `false`, groups render expanded by
   * default — the current Nimbus behavior.
   *
   * Per-item overrides win: an explicit `collapsed: false` on a config
   * item keeps that specific group expanded even when
   * `defaultCollapsed: true` is set globally. Useful for keeping a
   * "Getting started" group always visible while the rest of the rail
   * stays compact.
   *
   * @default false
   */
  defaultCollapsed?: boolean;
  /**
   * Relabel each section's landing link to a fixed string. Pass `true`
   * for "Overview" or a custom string for anything else. Applies to a
   * `directory:` autogenerate's leading landing link; config groups
   * expose their index as the group label itself, so those are
   * unaffected (unless `indexDisplay: "overview-leaf"` is also set, which
   * recasts every group index as a leading leaf and uses this string as
   * its label). When omitted or `false`, landing links keep their page
   * title.
   *
   * @default false
   */
  overviewLabel?: boolean | string;
  /**
   * How a group's landing page (the directory `index.mdx`) appears in the
   * rail:
   *   - `"header-link"` — the index is the clickable group header
   *     (a link); the header navigates to the landing page.
   *   - `"overview-leaf"` — the index is demoted to a leading child leaf
   *     labelled per `overviewLabel` (default "Overview") and the header
   *     becomes a non-interactive disclosure; the section's own landing is
   *     also pinned to the top of the rail.
   *
   * Applied per-page in `getSidebar` after scoping and the consumer
   * transform, so it never mutates the cached structural tree — breadcrumbs
   * and the header section tabs are unaffected, and prev/next (fed the same
   * returned tree) stays consistent.
   *
   * @default "header-link"
   */
  indexDisplay?: "header-link" | "overview-leaf";
}

/**
 * A top-level section derived from the sidebar tree — used to render the
 * header tab strip (or any other cross-section navigation). One per
 * top-level group; non-group items (links, externals) are skipped.
 */
export interface SidebarSection {
  /** Group label from `sidebar.items` (or the autogenerated directory name). */
  label: string;
  /** First link descendant's href — where the section "lives". */
  href: string;
  /** True when the current page is inside this section's tree. */
  isActive: boolean;
}

export type SidebarConfigItem =
  | string
  | { label: string; link: string; badge?: SidebarBadge }
  | {
      label?: string;
      autogenerate: { directory: string };
      collapsed?: boolean;
      badge?: SidebarBadge;
      /** Optional leading icon (astro-icon name) rendered before the label. */
      icon?: string;
    }
  | {
      label?: string;
      /**
       * Autogenerate from a named content collection. `getSidebar()` loads
       * collections referenced by sidebar items automatically. `prefix`
       * defaults to `/{collection}` (e.g. `/api` for `collection: "api"`)
       * unless the collection is the primary `docs` collection, which mounts
       * at root.
       */
      autogenerate: { collection: string; prefix?: string };
      collapsed?: boolean;
      badge?: SidebarBadge;
      /** Optional leading icon (astro-icon name) rendered before the label. */
      icon?: string;
    }
  | {
      label: string;
      items: SidebarConfigItem[];
      collapsed?: boolean;
      badge?: SidebarBadge;
      /** Optional leading icon (astro-icon name) rendered before the label. */
      icon?: string;
      /**
       * The URL prefix this group occupies (e.g. `/api`). Marks the group as
       * a section that owns a URL segment which may have no page of its own.
       * Used with `landing`.
       */
      segment?: string;
      /**
       * Where the group's label links. May differ from `segment` when the
       * segment URL itself has no page. Becomes the group's `indexHref`, so
       * breadcrumbs and the rail point at a real page rather than a dead URL.
       */
      landing?: string;
    };

// ---------------------------------------------------------------------------
// Sidebar tree (rendered output of getSidebar)
// ---------------------------------------------------------------------------

export type BadgeVariant =
  | "default"
  | "info"
  | "note"
  | "success"
  | "tip"
  | "warning"
  | "caution"
  | "danger";

export type SidebarBadge = string | { text: string; variant: BadgeVariant };

export interface SidebarLinkItem {
  type: "link";
  label: string;
  href: string;
  isCurrent?: boolean;
  badge?: SidebarBadge;
  attrs?: Record<string, string>;
  order: number;
  /** Internal: cross-section `external_link` redirect; never marked active. */
  _neverActive?: boolean;
}

export interface SidebarExternalLinkItem {
  type: "external";
  label: string;
  href: string;
  badge?: SidebarBadge;
  order: number;
}

export interface SidebarGroupItem {
  type: "group";
  label: string;
  order: number;
  collapsed?: boolean;
  badge?: SidebarBadge;
  /** Optional leading icon (astro-icon name) from `sidebar.group.icon`. */
  icon?: string;
  children: SidebarItem[];
  _indexId?: string;
  /**
   * Internal: the author's explicit `sidebar.label` for the group's landing
   * page, when set. NOT used as the group label (that's `sidebar.group.label`
   * or `title`); it's the LINK label for the landing entry — consumed by the
   * `overview-leaf` display mode so the lifted leaf reads as authored (e.g.
   * "About") instead of the default `overviewLabel` ("Overview").
   */
  _indexLabel?: string;
  /**
   * URL of the group's landing page (the directory's `index.mdx`), when one
   * exists. When set, the renderer makes the group label a link to the
   * landing page, which is not duplicated as a child of the group. When
   * `undefined`, the label is a non-interactive header and only the
   * children navigate.
   */
  indexHref?: string;
  /** True when the group's landing page is the current route. */
  indexIsCurrent?: boolean;
  /** Internal: cross-section `external_link` landing; never marked active. */
  _indexNeverActive?: boolean;
  /**
   * True when `indexHref` is an off-site URL (the directory's
   * `index.mdx` declared an absolute `external_link`). Renderers
   * should set `target="_blank" rel="noopener"` on the group label
   * link, matching how normal external sidebar links are rendered.
   * When omitted/false, `indexHref` is an in-site path.
   */
  indexIsExternal?: boolean;
  /**
   * The URL prefix this group occupies, when declared as a synthetic
   * section via the config `segment` key (e.g. `/ai`). Lets a section own
   * a URL segment that has no page of its own; the clickable landing lives
   * on `indexHref`.
   */
  segment?: string;
  /**
   * Internal: the URL prefix where this group's content lives, when
   * derived from an `autogenerate` config item. `deriveSidebarSections`
   * uses this as the section's href instead of the first link's href —
   * so a `Components` group autogenerated from a collection mounted at
   * `/components` links the section tab to `/components` (the landing
   * page) rather than `/components/accordion` (the alphabetically-first
   * child).
   */
  _prefix?: string;
  /**
   * Internal: the browser-href form of the URL subtree this group owns —
   * `/<dir>/` for an autogenerated group, or the `segment` for a manual one.
   * Stamped at build time so `isolateToBoundary` can positively identify the
   * boundary group at the glob-implied depth by route key, instead of the
   * fragile "all descendants under prefix" scan (which any descendant link
   * pointing out of the subtree — a cross-section `external_link` — defeats).
   */
  _routeKey?: string;
}

export type SidebarItem =
  | SidebarLinkItem
  | SidebarExternalLinkItem
  | SidebarGroupItem;

/**
 * A pass over the final sidebar tree (after scope and isolate), returning
 * the transformed tree. Passed to `getSidebar` as an argument rather than
 * via config, which is JSON-serialized and cannot carry functions.
 *
 * `sectionSlug` is seg0 and `module` is seg1 of the current path;
 * `indexEntryId` is the active section group's landing entry id, or
 * `undefined` for an index-less section.
 */
export type SidebarTransform = (ctx: {
  tree: SidebarItem[];
  sectionSlug: string;
  module?: string;
  currentSlug: string;
  indexEntryId?: string;
}) => SidebarItem[] | Promise<SidebarItem[]>;

// ---------------------------------------------------------------------------
// TOC + breadcrumbs + prev/next
// ---------------------------------------------------------------------------

export interface TOCItem {
  depth: number;
  text: string;
  slug: string;
  /** Where the link goes, when the heading isn't on this page (`#slug` otherwise). */
  href?: string;
}

export interface Breadcrumb {
  label: string;
  /**
   * Destination URL. Optional: a crumb for a node with no landing page
   * (e.g. an index-less folder) has no `href` and renders non-interactive.
   * Renderers must emit a `<span>` when `href` is absent.
   */
  href?: string;
}

export interface PrevNextLink {
  label: string;
  href: string;
}

export interface PrevNext {
  prev?: PrevNextLink;
  next?: PrevNextLink;
}

export interface PrevNextOverrides {
  prev?: string | { link?: string; label?: string } | false;
  next?: string | { link?: string; label?: string } | false;
}

// ---------------------------------------------------------------------------
// Page-level layout contract
// ---------------------------------------------------------------------------

/**
 * Optional banner shown at the top of a doc page.
 *
 *   <Banner content="Heads up!" variant="caution" />
 *   <Banner content="..." dismissible={{ id: "v2-release", days: 7 }} />
 */
export interface BannerProps {
  content: string;
  type?: "note" | "tip" | "caution" | "danger";
  /** When set, users can dismiss the banner; their preference is remembered. */
  dismissible?: {
    /** Stable identifier — change this when the banner content meaningfully changes. */
    id: string;
    /** How long the dismissal sticks (default: forever). */
    days?: number;
  };
}

/**
 * Metadata any Nimbus page hands its outer layout chrome.
 *
 * `BaseLayout` (the topmost shell — `<html>`, `<head>`, theme bootstrap,
 * font preloads) renders the same handful of fields regardless of what
 * kind of page it's wrapping. Specific page-shape layouts like
 * `DocsLayout` extend this with their own additional contract (sidebar,
 * TOC, breadcrumbs, etc. — see `DocsPageProps`).
 *
 * Every field is something the Nimbus framework knows how to handle:
 *   - `head` entries get concatenated with `config.head` in the layout.
 *   - `noindex` emits `<meta name="robots" content="noindex">` and removes the
 *     page from every machine-readable output (`llms.txt`, `llms-full.txt`,
 *     on-site search, sitemap) while keeping it addressable and navigable.
 *   - `title` / `description` populate `<title>` / `<meta name="description">`.
 */
export interface BasePageProps {
  title: string;
  description?: string;
  /** Page-level head additions, merged with `config.head`. */
  head?: HeadElement[];
  /**
   * Hide the page from machines while keeping it human-reachable. Emits
   * `<meta name="robots" content="noindex">` and drops the page from every
   * discovery output (`llms.txt`, `llms-full.txt`, on-site search,
   * sitemap); the page, its `.md` alternate, and nav links still resolve.
   */
  noindex?: boolean;
  /** Absolute URL or unbased logical path for this page's Markdown version. */
  markdownUrl?: string;
  /**
   * Page-level OG/Twitter image. An unbased logical path (e.g.
   * `/og/welcome.png`) or an absolute URL. Falls back to `config.socialImage`
   * when absent.
   */
  socialImage?: string;
  /**
   * Pixel size of `socialImage`, for `og:image:width`/`height`, when it's an
   * image Nimbus can't measure (a remote URL, a per-page file). Generated
   * cards and files in `public/` referenced by the config are sized already.
   */
  socialImageSize?: { width: number; height: number };
  /** Alt text for `socialImage`. Falls back to `config.socialImageAlt`. */
  socialImageAlt?: string;
  /**
   * The page's language as a BCP 47 tag (`fr`, `ar-SA`), when it differs from
   * `config.locale`. Sets `<html lang>`, `dir` for a right-to-left language,
   * `og:locale` and JSON-LD `inLanguage`.
   */
  locale?: string;
  /**
   * ISO date for `article:modified_time`. Today this is sourced from
   * frontmatter `lastUpdated`; a future git-based source can populate the
   * same prop without touching the layout.
   */
  lastUpdated?: Date;
  /**
   * Astro collection ID for this page (e.g. `"docs"`, `"docs-v1"`).
   * Forwarded to `NimbusHead` so it can look up cross-version alternates
   * and the canonical override. Pass `entry.collection` from your route.
   */
  collection?: string;
  /**
   * Astro entry id (slug) for this page. Forwarded to `NimbusHead` for
   * the alternates lookup. Pass `entry.id` from your route.
   */
  entryId?: string;
  /**
   * API-version context for a page in a versioned API family. Pass the
   * `version` and `coordinate` props from `getApiStaticPaths` (with
   * `collection` = the family); leave unset for docs and unversioned APIs.
   */
  apiVersion?: string;
  coordinate?: string;
}

/**
 * Props passed to a Nimbus docs layout (e.g. `DocsLayout.astro`).
 *
 * Extends `BasePageProps` with the additional fields a docs-style page
 * needs: a sidebar tree, on-page TOC, breadcrumbs, prev/next links, plus
 * docs-specific frontmatter like `template`, `banner`, `lastUpdated`.
 *
 * Every field is produced by either:
 *   - the validated frontmatter schema (`docsSchema`), or
 *   - a framework data helper (`getSidebar`, `getTOC`, `getBreadcrumbs`,
 *     `getPrevNext`), or
 *   - the validated config.
 *
 * Custom layouts can `Pick<>` the subset they need or `extends` to add
 * project-specific extras.
 */
export interface DocsPageProps extends BasePageProps {
  // --- Frontmatter passthrough -------------------------------------------
  /**
   * Layout mode. `"custom"` skips all chrome (sidebar, TOC, pagination) —
   * the framework gets out of the way for landing pages and custom layouts.
   * Per-key toggles (`sidebar: false`, `tableOfContents: false`, etc.) can
   * override individual pieces regardless of mode.
   */
  mode?: "doc" | "custom";
  /**
   * Whether the page is in the site search index. When undefined, derives
   * from `noindex`: a non-crawlable page is by default not searchable.
   */
  searchable?: boolean;
  /** Don't render in production; treat as `noindex` in dev. */
  draft?: boolean;

  // --- Computed by the page handler --------------------------------------
  /** URL pointing at this page's source on the repo host (computed from `config.editPattern`). */
  editUrl?: string;
  /** Optional top-of-page banner. */
  banner?: BannerProps;

  // --- Computed by framework data helpers --------------------------------
  /**
   * From `getSidebar()`. Pass `false` when the page opted out via
   * `sidebar: false` in frontmatter — the layout treats `false` as
   * "suppress all sidebar chrome" (desktop rail, mobile dialog, and the
   * header menu button that opens it). An empty array still renders the
   * column shell.
   */
  sidebar: SidebarItem[] | false;
  /**
   * From `getTOC()`. Pass `false` when the page opted out via
   * `tableOfContents: false` in frontmatter — the layout treats `false`
   * as "suppress the TOC rail entirely" rather than rendering an empty
   * column.
   */
  headings: TOCItem[] | false;
  /** From `getBreadcrumbs()`. */
  breadcrumbs: Breadcrumb[];
  /** From `getPrevNext()`. */
  prevNext: PrevNext;
}

// ---------------------------------------------------------------------------
// Lint diagnostics — the envelope `nimbus-docs lint` emits. Re-exported
// here (type-only) so consumers of `--format=json` output can type against
// it without reaching into internals.
// ---------------------------------------------------------------------------

export type {
  AuthoringRuleCode,
  Diagnostic,
  DiagnosticFix,
  RuleCode,
  Severity,
  SeverityConfig,
} from "./lint/diagnostic.js";

// ---------------------------------------------------------------------------
// Markdown pipeline — plugin input types for the `markdown.hastPlugins` /
// `markdown.mdastPlugins` integration options. Re-exported from `satteri` so
// consumers can type their plugin arrays without a direct `satteri` dependency.
// ---------------------------------------------------------------------------

export type { HastPluginInput, MdastPluginInput } from "satteri";

/**
 * Ambient declarations for virtual modules referenced from this package.
 *
 *   - `astro:config/client` — Astro's serializable config subset.
 *   - `virtual:nimbus/config` — emitted by the integration's Vite plugin
 *     at build time; resolves at runtime in the consuming Astro project.
 *   - `astro:content` — Astro's content-layer virtual module, generated
 *     per-project from the user's `content.config.ts`. Stubbed here so
 *     this package typechecks in isolation. Consuming projects have
 *     Astro's project-emitted types take precedence via TS declaration
 *     merging — the shapes below match Astro's public API for the
 *     subset this package consumes.
 *
 * This file has no top-level imports/exports so the declarations are
 * ambient (resolvable from dynamic `await import("…")` calls, not just
 * static imports).
 */

// The subset of Astro's client config this package reads, typed from Astro's
// own config. Referencing all of `astro/client` would also replace the
// `astro:content` stub below with Astro's generic declarations.
declare module "astro:config/client" {
  export const trailingSlash: import("astro").AstroConfig["trailingSlash"];
  export const build: Pick<import("astro").AstroConfig["build"], "format">;
}

declare module "virtual:nimbus/remote-operations" {
  /** Scope (`collection` or `collection@version`) → coordinate → operation, from other sites. */
  export const operations: Record<string, Record<string, import("../_internal/api/api-view-types.js").ApiOperationPage>>;
}

declare module "virtual:nimbus/config" {
  export const config: import("../types.js").RuntimeNimbusConfig;
  export const indexedCollections: readonly string[];
  export const emptyCollections: readonly string[];
  /** Collections made with `partialsCollection()`. */
  export const partialCollections: readonly string[];
  /** Whether `content.config.ts` provably declares no `docs` collection. */
  export const primaryCollectionAbsent: boolean;
  /**
   * The partial build (`NIMBUS_BUILD_ONLY`) this output is, or null. A slice
   * without the root collection keeps its site-wide files under `prefix`
   * (base-free, like every output path); `search` holds served URLs.
   */
  export const buildSlice: {
    collections: readonly string[];
    prefix: string;
    search: { bundle: string; merge: readonly string[] };
  } | null;
  /** The Pagefind bundle to load and the bundles to merge into it: served URLs, base included. */
  export const searchIndex: { bundle: string; merge: readonly string[] };
  export const requestRenderingCollections: readonly string[];
  export const versionAlternates: import("../_internal/version-alternates.js").VersionAlternatesTable;
  export const apiCollections: readonly string[];
  /** [collection, where it's served] for collections served by a route helper. */
  export const collectionRoutes: ReadonlyArray<[string, import("../_internal/collection-routes.js").CollectionMount]>;
  /** Static-folder routes that import a route helper in a shape the build couldn't read. */
  export const unreadCollectionRoutes: ReadonlyArray<import("../_internal/collection-routes.js").UnreadRoute>;
  /** Whether the section `llms.txt` route serves nested sections (`[...section]`). */
  export const nestedLlmsSections: boolean;
  export const pageAssets: import("../_internal/api/page-assets-runtime.js").ApiPageAssetManifest;
  /** collection → version ("" when unversioned) → page list filename, for versions with an on-demand sidebar. */
  export const navLists: Record<string, Record<string, string>>;
  /** collection → version ("" when unversioned) → page list filename, for every version. */
  export const apiLists: Record<string, Record<string, string>>;
  export const headDefaults: {
    favicon: { file: string; type: string };
    socialImage: string;
    ogCard: { sitePath: string; pagePrefix: string; size: { width: number; height: number } };
    imageSizes: Record<string, { width: number; height: number }>;
  };
}

declare module "virtual:nimbus/headings" {
  export const generation: number;
  export const base: string;
  export const records: import("../_internal/prepared-headings.js").PreparedHeadingRecord[];
  /** Dev only: the module holding just this page's record. */
  export const load:
    | ((collection: string, id: string) => Promise<{
        generation: number;
        base: string;
        records: import("../_internal/prepared-headings.js").PreparedHeadingRecord[];
      }>)
    | undefined;
}

declare module "virtual:nimbus/agent-endpoint-assets" {
  export const manifest:
    | import("../_internal/agent-endpoint-assets.js").StagedAgentEndpointManifest
    | null;
}

declare module "virtual:nimbus/live-collections" {
  /** The site's `src/live.config.*` collections, or none. */
  export const collections: Record<string, unknown>;
}

declare module "virtual:nimbus/markdown-routes" {
  export const routes: import("../_internal/markdown-routes.js").MarkdownRouteRecord[];
}

declare module "virtual:nimbus/agent-endpoint-asset-loader" {
  export function fetchAgentEndpointAsset(
    path: string,
    request: Request,
  ): Promise<Response> | null;
}

declare module "virtual:nimbus/api-build-config" {
  export const api: import("../types.js").ApiSpec[];
  export const root: string;
}

declare module "virtual:nimbus/coordinates" {
  // The coordinate-citation index, as the compact documents it resolves
  // against. Its own module (not `virtual:nimbus/config`) so it stays out of
  // the runtime Worker bundle — imported only by prerendered agent-surface
  // code. See `load-citation-index.ts`.
  export const index: import("../_internal/api/coordinate-document.js").CoordinateIndexPayload;
  export const manifest: import("../types.js").CoordinatesManifest;
}

declare module "virtual:nimbus/icons" {
  export type Icon = string;
  export const config: { include: Record<string, string[]> };
  const icons: Record<string, import("@iconify/types").IconifyJSON>;
  export default icons;
}

declare module "astro:content" {
  // In a real project this is `keyof DataEntryMap` (the union of every
  // registered collection name). Stubbed loose here so the package
  // typechecks in isolation; the consumer's project-emitted types take
  // precedence via declaration merging.
  export type CollectionKey = string;

  export interface CollectionEntry<C extends string = string> {
    id: string;
    collection: C;
    data: Record<string, unknown>;
    body?: string;
    digest?: number | string;
  }

  export interface SchemaContext {
    image: () => unknown;
  }

  export function getCollection<C extends string = string>(
    collection: C,
    filter?: (entry: CollectionEntry<C>) => boolean,
  ): Promise<CollectionEntry<C>[]>;

  export function getEntry<C extends string = string>(
    collection: C,
    id: string,
  ): Promise<CollectionEntry<C> | undefined>;

  export function getLiveEntry(
    collection: string,
    filter: Record<string, unknown>,
  ): Promise<{
    entry?: { id: string; data: Record<string, unknown> };
    error?: Error;
  }>;

  export function render(entry: CollectionEntry<string>): Promise<{
    Content: import("astro/runtime/server/index.js").AstroComponentFactory;
    headings: { depth: number; text: string; slug: string }[];
  }>;
}

// Vite extends `ImportMeta` with `env`. Astro inherits this. Declared here
// so isolated-package tsc can resolve `import.meta.env.PROD`; consuming
// projects already have Vite's identical declaration via @types augmentation.
interface ImportMetaEnv {
  readonly PROD: boolean;
  readonly DEV: boolean;
  readonly MODE: string;
  readonly SSR: boolean;
  readonly BASE_URL: string;
  readonly [key: string]: unknown;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "virtual:nimbus/agent-capabilities" {
  export const capabilities: import("../types.js").AgentCapabilities;
  export const options: import("../_internal/agent-discovery.js").AgentDiscoveryOptions;
}

declare module "virtual:nimbus/staged-asset-loader" {
  export const base: string;
  export function fetchStagedAsset(
    path: string,
    request: Request,
  ): Promise<Response | null> | Response | null;
  export function readStagedAssetFile(path: string): Promise<string | null>;
}

declare module "virtual:nimbus/try-it-policy" {
  export const table: import("../_internal/try-it/proxy.js").ProxyTable;
}

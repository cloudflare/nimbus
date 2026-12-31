/**
 * Main entry for `nimbus-docs`.
 *
 * Exports the config helper, data helpers
 * (sidebar, prev/next, breadcrumbs, TOC), and the page composition helpers
 * (`getDocsStaticPaths`, `getDocsPageProps`).
 *
 * Helpers read the user's config from `virtual:nimbus/config` (provided
 * by our Vite plugin) and content entries from `astro:content`. Both
 * are external in tsdown and resolved at the consumer's build time.
 */

import { llmsSidebarPosition } from "./_internal/llms-order.js";
import {
  loadApiCollections,
  loadEmptyCollections,
  loadIndexedCollections,
  loadMountContext,
  loadNestedLlmsSections,
  loadNimbusConfig,
  loadPartialCollections,
  loadPrimaryCollectionAbsent,
  loadUnreadCollectionRoutes,
  loadVersionAlternates,
} from "./_internal/runtime-config.js";
import { notAPageCollectionMessage } from "./_internal/page-collection-error.js";
import { loadCollectionOrWarn } from "./_internal/load-collection.js";
import { runtimeWarn } from "./_internal/runtime-warn.js";
import { parseContentSourcePath } from "./_internal/source-paths.js";
import {
  getVisibleEntry,
  getVisibleEntries,
  getVisibleEntriesByCollection,
  clearContentCaches,
} from "./_internal/content.js";
import {
  audienceCacheKey,
  resolveAudience,
  type ProjectionContext,
} from "./_internal/projection.js";
import {
  applyOverviewLeaf,
  buildSidebarTree,
  collectSidebarCollectionRefs,
  rewriteSidebarItemsForVersion,
  sidebarReadsPrimary,
  cloneSidebarTree,
  deriveSidebarSections,
  deriveTransformCtx,
  findActivePath,
  isolateToBoundary,
  markActiveState,
  scopeToCurrentSection,
  sidebarHash,
  type NestedCollection,
} from "./_internal/sidebar.js";
import { entryRouteKey } from "./_internal/astro-slug.js";
import { ogImagePageKey, pageUrls } from "./_internal/page-urls.js";
import { publishedAgentUrls } from "./_internal/agent-surfaces-runtime.js";
import {
  stripBase,
  toDocumentHref,
  toRouteKey,
  withBase,
  withoutHtmlExtension,
} from "./_internal/url.js";
import {
  COLLECTION_URLS_DOCS,
  NO_ROUTES,
  PRIMARY_COLLECTION,
  collectionLabel as resolveCollectionSlug,
  collectionMountPrefix as resolveCollectionPrefix,
  collectionsByFolder,
  routeFolder,
  type MountContext,
} from "./_internal/collection-mount.js";
import {
  componentCoordinates,
  renderEntryAsMarkdown,
  type RenderEntryAsMarkdownOptions,
} from "./_internal/transform.js";
import { hasCitation, resolveCitations } from "./_internal/api/citations.js";
import { apiLlmsFullBlock, buildLlmsFullMarkdown } from "./_internal/llms-full.js";
import { isDiscoverable } from "./_internal/discoverability.js";
import {
  assembleBreadcrumbs,
  breadcrumbsFromUrl,
  composeRouteBreadcrumbs,
  getPrevNext as buildPrevNext,
  segmentLabel,
  type BreadcrumbOptions,
} from "./_internal/navigation.js";
import { getHeadings } from "./_internal/toc.js";
import {
  clearValidInternalLinksCache,
  getValidInternalLinks,
} from "./_internal/valid-internal-links.js";
import {
  resolveApiPage,
  resolveProsePage,
  type PageResolution,
  type PageResolutionContext,
  type ProsePage,
} from "./_internal/page-resolution.js";
import { NAV_STATE_KEYS, restoreNavState } from "./client/nav-sidebar.js";
import { restoreChoice } from "./client/choice.js";
import { readUrlParam, writeUrlParam } from "./client/url-param.js";
import {
  projectConfiguredApiNav,
  projectConfiguredApiPage,
  projectConfiguredApiPageProps,
  projectConfiguredApiVersionNav,
} from "./_internal/api-projector.js";

import type {
  ApiVersionStatus,
  Breadcrumb,
  CoordinatesManifest,
  PrevNext,
  PrevNextOverrides,
  ResolvedVersions,
  SidebarItem,
  SidebarSection,
  SidebarTransform,
  TOCItem,
  VersionAlternateRecord,
  VersionStatus,
} from "./types.js";

export type {
  ApiVersionSpec,
  ApiVersionStatus,
  BadgeVariant,
  Breadcrumb,
  NimbusConfig,
  PrevNext,
  PrevNextLink,
  PrevNextOverrides,
  ResolvedVersions,
  RenderingConfig,
  RenderingMode,
  SearchProvider,
  SearchResult,
  SidebarBadge,
  SidebarConfig,
  SidebarConfigItem,
  SidebarExternalLinkItem,
  SidebarGroupItem,
  SidebarItem,
  SidebarLinkItem,
  SidebarSection,
  SidebarTransform,
  TOCItem,
  VersionAlternateRecord,
  VersionAlternatesTable,
  VersionPageRef,
  VersionStatus,
  VersionsConfig,
} from "./types.js";

export type { Heading } from "./_internal/partial-headings.js";

/**
 * Collect headings from rendered HTML (see {@link getHeadingsFromHtml}).
 *
 * Use when a page's `Content` is rendered to a string so that runtime
 * headings (e.g. those injected via `set:html`) reach the TOC. Feed the
 * result to {@link getTOC}.
 */
export { getHeadingsFromHtml } from "./_internal/rendered-headings.js";

/**
 * Rendered content set inside another page's outline: `h1` and `h2` become
 * `headingLevel`, deeper headings follow, ids are dropped, and links to those
 * sections go to `sourceUrl`. `NestedContent.astro` applies it to its slot.
 */
export { nestContent, type NestedContentOptions } from "./_internal/nested-content.js";

/**
 * Define a typed Nimbus config.
 */
export { defineConfig } from "./config.js";

/** Deterministic short hash of the sidebar structure (for sessionStorage invalidation). */
export { sidebarHash };

/** Prefix a site-root-relative URL with Astro's configured base path. */
export { entryRouteKey, stripBase, withBase };

/** The `noindex` visibility contract for custom indexes and full Markdown routes. */
export { isDiscoverable };

/** Render an Astro content entry's raw MDX body as clean markdown. */
export { renderEntryAsMarkdown };

/**
 * `renderEntryAsMarkdown` with the coordinate-citation index loaded and
 * passed through, so `api.ref:` citations resolve. Prerendered routes only.
 */
/**
 * A prepared API page with its `markdownHref` only where a route of the site
 * serves that URL; the view model synthesizes it for every default-version
 * page.
 */
async function withPublishedMarkdownHref<T extends { markdownHref?: string }>(page: T): Promise<T> {
  if (page.markdownHref === undefined) return page;
  const publishes = await publishedAgentUrls();
  if (publishes(page.markdownHref)) return page;
  const { markdownHref: _unpublished, ...rest } = page;
  return rest as T;
}

async function coordinateTargetsOf({ body, filePath }: Parameters<typeof renderEntryAsMarkdown>[0]) {
  const coordinates = body ? componentCoordinates(body, filePath) : [];
  if (coordinates.length === 0) return undefined;
  const { loadComponentTargets } = await import("./_internal/api/coordinate-components.js");
  return loadComponentTargets(coordinates, runtimeCoordinateSources(undefined));
}

export async function getEntryMarkdown(
  entry: Parameters<typeof renderEntryAsMarkdown>[0],
  options: Omit<RenderEntryAsMarkdownOptions, "citationIndex"> = {},
): Promise<string> {
  const { loadCitationIndex } =
    await import("./_internal/api/load-citation-index.js");
  // Loading the config sets the link policy, so citations get Astro's URL shape.
  await loadNimbusConfig();
  return renderEntryAsMarkdown(entry, {
    ...options,
    citationIndex: await loadCitationIndex(),
    coordinateTargets: options.coordinateTargets ?? (await coordinateTargetsOf(entry)),
  });
}

/**
 * This site's published coordinate manifest (local collections only), served at
 * `/nimbus-api/coordinates.json`. Prerendered routes only.
 */
export async function getCoordinatesManifest(): Promise<CoordinatesManifest> {
  const { loadCoordinatesManifest } =
    await import("./_internal/api/load-citation-index.js");
  return loadCoordinatesManifest();
}

/**
 * The canonical Shiki transformer chain — diff / highlight / focus /
 * error-level / word notations, meta highlight, plus the title-frame +
 * language-badge transformer. Pre-wired into the markdown pipeline for
 * fenced MDX blocks; re-export it so `Code.astro` can pass the same
 * list to Astro's built-in `<Code>` component (which accepts
 * `transformers` as a prop but doesn't auto-read `shikiConfig`).
 */
export { defaultCodeTransformers } from "./_internal/code-transformers.js";

/**
 * Return visible entries across the user's configured `collections`.
 * Drafts are filtered in production builds. Pass an explicit
 * `collections` argument to scope the query to a subset.
 *
 * Literal collection names preserve their Astro `CollectionEntry` types;
 * runtime-derived names return the union of registered collection entries.
 */
export { getVisibleEntry, getVisibleEntries };

// ---------------------------------------------------------------------------
// Agent-facing indexing
// ---------------------------------------------------------------------------

export interface IndexedEntry {
  /**
   * The Astro CollectionEntry, widened to the union of every registered
   * collection (`CollectionKey`). Using the bare `string` argument here
   * resolves to `never` in a consumer's project — Astro's real
   * `CollectionEntry<C extends CollectionKey>` has no string index
   * signature, so `CollectionEntry<string>` collapses and `.id`/`.data`
   * vanish. `CollectionKey` keeps the field usable across collections.
   */
  entry: import("astro:content").CollectionEntry<
    import("astro:content").CollectionKey
  >;
  /** Collection this entry belongs to (e.g. `"docs"`, `"blog"`). */
  collection: string;
  /** Display title — schema field if present, otherwise the entry id. */
  title: string;
  /** Description — undefined when the schema doesn't expose one or it's empty. */
  description: string | undefined;
  /**
   * Site-relative page URL (no origin), with a trailing slash on HTML
   * document routes. The primary docs collection mounts at root; every
   * other collection mounts under its name (`/blog/my-first-post/`). For
   * `.md` alternates use `markdownUrl`, not this field — the root-index
   * case (`/`) needs a different shape.
   */
  url: string;
  /**
   * Site-relative URL of the page's clean-markdown alternate, e.g.
   * `/getting-started/index.md` (or `/index.md` for the root entry).
   * Consumers should use this directly rather than synthesizing from `url`.
   * `undefined` when no route of the site serves the page's `.md` URL.
   */
  markdownUrl: string | undefined;
  /**
   * Site-relative URL of the page's raw-source alternate, e.g.
   * `/getting-started/index.mdx`. `index.md` is the clean Markdown version for
   * reading, while `index.mdx` preserves the prepared authored source.
   * `undefined` when the entry has no string body to serve (data-loader
   * collections) — such entries get no `.mdx` route.
   */
  sourceUrl: string | undefined;
  /**
   * Site-relative URL of the page's generated OG card, `/og/<page>.png`
   * (`/og/index.png` for the site root), as emitted by the starter's
   * `src/pages/og/[...slug].ts` from {@link getOgImagePages}.
   */
  ogImageUrl: string;
  /**
   * Version label this entry belongs to, resolved through the site's
   * `versions` manifest: `versions.current` for the primary `docs`
   * collection, `<v>` for a registered `docs-<v>` collection. `undefined`
   * when the site is unversioned or the collection is not a docs version
   * (`blog`, `api`, …) — surfaces must emit nothing in that case, so
   * unversioned sites stay byte-identical.
   */
  version: string | undefined;
}

export interface IndexedTopLevelGroup {
  /** Top-level slug — first URL segment under root. */
  slug: string;
  /** Display label (today: identical to `slug`; reserved for future sidebar-label integration). */
  label: string;
  /** Entries inside this group, sorted alphabetically by url. */
  members: IndexedEntry[];
  /**
   * What kind of group this is:
   *   - `"primary"` — a folder inside the primary `docs` collection.
   *   - `"secondary"` — a separate non-version collection (`blog`, `api`, …).
   *   - `"version"` — an older docs version (`docs-v1`, …). The root
   *     `/llms.txt` typically filters these out; per-section files
   *     include them so `/v1/llms.txt` still ships.
   */
  kind: "primary" | "secondary" | "version";
  /**
   * True for a version collection listed in `versions.hidden`. Hidden
   * versions stay URL-reachable but are kept off indexing surfaces
   * (root and per-section `llms.txt`); per-section routes should skip
   * groups where `hidden === true`.
   */
  hidden: boolean;
}

export interface IndexedTopLevel {
  /**
   * Single-entry top-level items — the root `/llms.txt` links directly
   * to each leaf's `.md` alternate. Sorted alphabetically by `url`.
   */
  leaves: IndexedEntry[];
  /**
   * Multi-entry top-level items — each becomes a section file at
   * `/<slug>/llms.txt`. Sorted alphabetically by `slug`.
   */
  groups: IndexedTopLevelGroup[];
}

/**
 * Cross-collection entry list backing the agent-facing routes
 * (`llms.txt`, per-page `.md` alternates, `llms-full.txt`) and internal
 * link validation. Implements the indexing baseline of the two-layer
 * architecture documented at `/features/llms-txt`:
 *
 *   - **Multi-collection by default, zero opt-in.** Iterates every
 *     collection registered in `src/content.config.ts` except names
 *     matching `partials` or starting with `_` (reserved).
 *   - **Schema-tolerant.** Reads `title` and `description` if present;
 *     falls back to the entry id for the title and omits the
 *     description otherwise.
 *   - **Drops `draft: true` only.** Keeps `noindex: true` pages — they
 *     stay valid link targets, version landing pages, and navigable.
 *     Discovery surfaces filter them via `isDiscoverable`, not here.
 *
 * The returned shape is identical regardless of which factory created
 * the collection: hand-rolled `defineCollection({ loader, schema })`
 * collections work without modification.
 */
// Cached across pages (dev too); cleared on content change. Partitioned by
// audience key so a per-identity projection can't poison the public cache.
const indexedEntriesCache = new Map<string, IndexedEntry[]>();

export async function getIndexedEntries(
  ctx?: ProjectionContext,
): Promise<IndexedEntry[]> {
  const audience = resolveAudience(ctx);
  const cacheKey = audienceCacheKey(audience);
  const cached = indexedEntriesCache.get(cacheKey);
  if (cached) return cached;
  const { getCollection } = await import("astro:content");
  // The page-collection list: collections made with Nimbus's helpers, plus
  // configured API collections. Read from the build's registry record via
  // `virtual:nimbus/config` — a site with none indexes nothing.
  const names = await loadIndexedCollections();
  // A partial build's empty collections: skipped here rather than asked of
  // Astro, which would warn "does not exist or is empty" per call.
  const empty = new Set(await loadEmptyCollections());
  // Query-mode API families: discovery is default-only. Non-default entries
  // have no URLs of their own (their store ids are not routes), so they stay
  // out of llms indexes, social images, previous/next, and negotiation.
  const config = await loadNimbusConfig();
  const queryModeDefaults = new Map<string, string>();
  for (const entry of config.api ?? []) {
    if (entry.versionUrl?.in !== "query" || !entry.versions) continue;
    const fallback = entry.versions.find((v) => v.default) ?? entry.versions[0];
    queryModeDefaults.set(entry.collection, fallback!.version);
  }

  const indexed: IndexedEntry[] = [];
  for (const name of names) {
    // Surfaces a failed registered collection instead of silently dropping it.
    const { hasApiPageAssets, getApiAssetEntries } =
      await import("./_internal/api/page-assets-runtime.js");
    // The empty check comes first: an API collection with `bundle: false`
    // has its asset family staged whether or not the slice holds it.
    const { entries, warning } = empty.has(name)
      ? { entries: [], warning: undefined }
      : (await hasApiPageAssets(name))
        ? { entries: await getApiAssetEntries(name), warning: undefined }
        : await loadCollectionOrWarn<
      import("astro:content").CollectionEntry<string>
    >(name, (n) => getCollection(n as any));
    if (warning) runtimeWarn(warning);
    const prefix = resolveCollectionPrefix(name, await loadMountContext());
    const collectionVersion = await getCurrentVersion(name);
    const publishes = await publishedAgentUrls();
    for (const entry of entries) {
      const data = (entry.data ?? {}) as Record<string, unknown>;
      if (data.draft === true) continue;
      const queryDefault = queryModeDefaults.get(name);
      if (
        queryDefault !== undefined &&
        typeof data.version === "string" &&
        data.version !== queryDefault
      ) {
        continue;
      }

      // A versioned API family stamps a per-entry `data.version`; prefer it over
      // the docs-axis `getCurrentVersion` (which is null for API collections).
      const entryVersion =
        typeof data.version === "string"
          ? data.version
          : (collectionVersion ?? undefined);

      const title =
        typeof data.title === "string" && data.title.length > 0
          ? data.title
          : entry.id;
      const rawDescription = data.description;
      const description =
        typeof rawDescription === "string" && rawDescription.length > 0
          ? rawDescription
          : undefined;

      indexed.push({
        entry,
        collection: name,
        title,
        description,
        ...pageUrls(prefix, entry, publishes),
        version: entryVersion,
      });
    }
  }
  indexedEntriesCache.set(cacheKey, indexed);
  return indexed;
}

/**
 * Every indexed page, keyed by its card's path under `/og/` (`.png`
 * included), so a route that uses each key as its `slug` writes the card at
 * the page's `ogImageUrl`. The starter's `src/pages/og/[...slug].ts`:
 *
 * ```ts
 * export const getStaticPaths = async () =>
 *   Object.entries(await getOgImagePages()).map(([slug, page]) => ({ params: { slug }, props: { page } }));
 * ```
 */
export async function getOgImagePages(): Promise<Record<string, IndexedEntry>> {
  return Object.fromEntries(
    (await getIndexedEntries()).map((item) => [
      ogImagePageKey(item.ogImageUrl),
      item,
    ]),
  );
}

/**
 * The label of a page's nearest parent, as its breadcrumbs name it: the
 * sidebar group or folder above a docs page, the section above an API page
 * (its tag, or the API's own root). `undefined` for a top-level page. The
 * starter's share cards print it above the title.
 */
export async function getPageSection(page: IndexedEntry): Promise<string | undefined> {
  if ((await loadApiCollections()).includes(page.collection)) {
    // API pages take their trail from the spec's sections, not the sidebar
    // or the URL, so read it from the page itself.
    const data = page.entry.data as { coordinate?: string; version?: string; prepared?: unknown };
    if (typeof data.coordinate !== "string") return undefined;
    const { isPreparedApiPage } = await import("./_internal/api/prepared.js");
    if (isPreparedApiPage(data.prepared)) return data.prepared.page.breadcrumbs.at(-1)?.label;
    const { hasApiPageAssets, getApiAssetPage } = await import("./_internal/api/page-assets-runtime.js");
    const props = (await hasApiPageAssets(page.collection))
      ? (await getApiAssetPage(page.collection, data.version ?? null, data.coordinate)).page
      : THIN_API_ENTRIES
        ? await projectConfiguredApiPageProps(page.collection, data.version ?? null, data.coordinate)
        : undefined;
    return props?.breadcrumbs.at(-1)?.label;
  }
  // A docs page's trail ends with the page itself, after the root crumb.
  const crumbs = await getBreadcrumbs(page.url.replace(/\/$/, "") || "/", { collection: page.collection });
  return crumbs.length > 2 ? crumbs.at(-2)?.label : undefined;
}

/**
 * Partition the indexed entries into the shape the root `/llms.txt`
 * and `/[section]/llms.txt` routes need.
 *
 * Convention:
 *   - Primary `"docs"` entries follow the leaf/group rule based on
 *     their `entry.id` top segment (matches single-collection behavior).
 *   - Every other collection becomes a single top-level group named
 *     after the collection, regardless of how many entries it has.
 *     This matches the URL convention (`/api/...`, `/blog/...`).
 */
export async function getIndexedTopLevel(): Promise<IndexedTopLevel> {
  const items = (await getIndexedEntries()).filter((item) =>
    isDiscoverable(item.entry),
  );
  const versions = await getVersions();
  const mountContext = await loadMountContext();

  // Build two buckets keyed by their URL-facing slug:
  //   - primary: top-level slug under the `docs` collection
  //   - secondary: every other collection (versions tagged separately
  //     below so consumers can filter the root listing)
  const primaryBuckets = new Map<string, IndexedEntry[]>();
  const secondaryBuckets = new Map<string, IndexedEntry[]>();
  const versionSlugs = new Set<string>(versions?.others ?? []);
  const hiddenSlugs = new Set<string>(versions?.hidden ?? []);

  for (const item of items) {
    const prefix = resolveCollectionPrefix(item.collection, mountContext);
    if (prefix === "") {
      const top = item.entry.id.split("/")[0]!;
      const bucket = primaryBuckets.get(top);
      if (bucket) bucket.push(item);
      else primaryBuckets.set(top, [item]);
    } else {
      // Bucket secondary collections by where they're served (`v1` for
      // `docs-v1`, the route's folder for a moved collection) so the
      // emitted group label and URL prefix match the route shape.
      const slug = prefix.slice(1);
      const bucket = secondaryBuckets.get(slug);
      if (bucket) bucket.push(item);
      else secondaryBuckets.set(slug, [item]);
    }
  }

  const leaves: IndexedEntry[] = [];
  const groups: IndexedTopLevelGroup[] = [];

  for (const [slug, members] of primaryBuckets) {
    const isLeaf = members.length === 1 && members[0]!.entry.id === slug;
    if (isLeaf) {
      leaves.push(members[0]!);
    } else {
      groups.push({
        slug,
        label: slug,
        members,
        kind: "primary",
        hidden: false,
      });
    }
  }
  for (const [slug, members] of secondaryBuckets) {
    const kind: "version" | "secondary" = versionSlugs.has(slug)
      ? "version"
      : "secondary";
    groups.push({
      slug,
      label: slug,
      members,
      kind,
      hidden: hiddenSlugs.has(slug),
    });
  }

  leaves.sort((a, b) => a.url.localeCompare(b.url));
  groups.sort((a, b) => a.slug.localeCompare(b.slug));
  for (const g of groups) {
    g.members.sort((a, b) => a.url.localeCompare(b.url));
  }

  return { leaves, groups };
}

/**
 * Render one indexed entry to clean Markdown, dispatching by collection.
 * Prose entries render their MDX body via `renderEntryAsMarkdown`. OpenAPI
 * reference entries carry no body, so their frozen view-model is projected and
 * emitted through the `./api` seam — dynamic-imported so the engine and its
 * parser stay out of the main bundle for prose-only sites. Both `llms-full.txt`
 * and the served `.md` route go through here, so the two never drift.
 */
export async function renderIndexedEntryMarkdown(
  item: IndexedEntry,
  options?: { base?: string },
): Promise<string> {
  const apiCollections = await loadApiCollections();
  if (!apiCollections.includes(item.collection)) {
    return getEntryMarkdown(item.entry, { base: options?.base });
  }
  const { renderApiPageMarkdown } = await import("./_internal/api/markdown.js");
  const { isPreparedApiPage } = await import("./_internal/api/prepared.js");
  const apiData = item.entry.data as {
    coordinate?: string;
    prepared?: unknown;
  };
  const coordinate = apiData.coordinate;
  if (typeof coordinate !== "string") {
    throw new Error(
      `nimbus-docs: API entry "${item.entry.id}" in collection "${item.collection}" ` +
        `is missing its coordinate — the apiCollection() loader should have set it.`,
    );
  }
  if (isPreparedApiPage(apiData.prepared)) {
    return renderApiPageMarkdown(apiData.prepared.page, { base: options?.base });
  }
  const { hasApiPageAssets, getApiAssetPage } =
    await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(item.collection)) {
    const { page } = await getApiAssetPage(
      item.collection,
      item.version ?? null,
      coordinate,
    );
    return renderApiPageMarkdown(page, { base: options?.base });
  }
  if (!THIN_API_ENTRIES) {
    throw new Error(
      `nimbus-docs: API entry "${item.entry.id}" in collection "${item.collection}" ` +
        "is missing its prepared page data — rebuild the apiCollection() index.",
    );
  }
  const version = (item.entry.data as { version?: string }).version;
  // Markdown renders code from source, so skip the HTML route's highlighting.
  const page = await projectConfiguredApiPageProps(
    item.collection,
    version ?? null,
    coordinate,
  );
  return renderApiPageMarkdown(page, {
    base: options?.base,
  });
}

/** Each API version's landing page URL, by collection. */
async function apiLandingsOf(apiCollections: ReadonlySet<string>): Promise<Map<string, string[]>> {
  const { apiAssetTargets } = await import("./_internal/api/page-assets-runtime.js");
  const landings = new Map<string, string[]>();
  for (const collection of apiCollections) {
    landings.set(collection, (await apiAssetTargets(collection)).map((target) => target.mountPath || "/"));
  }
  return landings;
}

/**
 * Each API page's index in its version's nav, from wherever the build keeps
 * that nav: the prepared nav on the overview entry, the page-asset index, or
 * the model a thin entry renders from.
 */
async function apiNavOrderOf(
  entries: readonly IndexedEntry[],
  apiCollections: ReadonlySet<string>,
): Promise<(collection: string, id: string) => number | undefined> {
  const [{ apiLlmsPlacement }, { isPreparedApiPage }, assets] = await Promise.all([
    import("./_internal/api/llms-sections.js"),
    import("./_internal/api/prepared.js"),
    import("./_internal/api/page-assets-runtime.js"),
  ]);
  type Version = { collection: string; version: string | null; navEntryId?: string; pages: Map<string, string> };
  const versions = new Map<string, Version>();
  for (const { collection, entry } of entries) {
    if (!apiCollections.has(collection)) continue;
    const data = entry.data as { coordinate?: unknown; version?: unknown; prepared?: unknown };
    if (typeof data.coordinate !== "string") continue;
    const version = typeof data.version === "string" ? data.version : null;
    const key = `${collection}\0${version ?? ""}`;
    let group = versions.get(key);
    if (!group) versions.set(key, (group = { collection, version, pages: new Map() }));
    group.pages.set(data.coordinate, entry.id);
    if (isPreparedApiPage(data.prepared)) group.navEntryId = data.prepared.navEntryId;
  }
  const navItems = async ({ collection, version, navEntryId }: Version) => {
    if (navEntryId !== undefined) {
      // The nav rides on the API's overview entry, which the indexes may not list.
      const prepared = ((await getVisibleEntry(collection, navEntryId))?.data as { prepared?: unknown } | undefined)?.prepared;
      return isPreparedApiPage(prepared) ? prepared.nav?.nav.items : undefined;
    }
    if (await assets.hasApiPageAssets(collection)) {
      const target = (await assets.apiAssetTargets(collection)).find((candidate) => version === null ? candidate.isDefault : candidate.version === version);
      return target ? assets.apiAssetMetadata(await assets.readApiAssetIndex(target)).nav.nav.items : undefined;
    }
    return (await projectConfiguredApiVersionNav(collection, version)).items;
  };
  const order = new Map<string, number>();
  for (const group of versions.values()) {
    const items = await navItems(group);
    if (!items) continue;
    for (const [coordinate, index] of apiLlmsPlacement(items, (coordinate) => group.pages.get(coordinate)).order) {
      order.set(`${group.collection}\0${group.pages.get(coordinate)}`, index);
    }
  }
  return (collection, id) => order.get(`${collection}\0${id}`);
}


/**
 * Render the full published documentation as one Markdown document for the
 * `llms-full.txt` route. One fetch returns every discoverable current page as
 * clean Markdown, with no crawling.
 *
 * Scope matches the root `llms.txt`: the primary `docs` collection plus
 * every secondary collection, **excluding** non-current version collections
 * (`docs-<v>`) — old versions keep their own per-version indexes and never
 * multiply this document — and **excluding** `noindex: true` pages (see
 * {@link isDiscoverable}), which stay addressable but off discovery indexes.
 *
 * Contract (see `buildLlmsFullMarkdown` for the collation rules):
 *   - Entries are sorted by `url`; output is deterministic across rebuilds.
 *   - Each entry is a `#`-level block (bodies render at `##` and below).
 *   - The document header cross-references `/llms.txt`.
 *
 * The starter route reads the prebuilt full-document endpoint payload. A site
 * that wants a different policy (per-version, filtered, chunked) should generate
 * its own output at build time rather than compose runtime entry renderers, which do
 * not carry build-only partial or API rendering context. Pass Astro's
 * `import.meta.env.BASE_URL` as `base` when the site supports sub-path deploys.
 */
export async function renderLlmsFullMarkdown(options?: {
  base?: string;
}): Promise<string> {
  const config = await loadNimbusConfig();
  const versions = await getVersions();
  const entries = await getIndexedEntries();

  // Exclude non-current version collections — same predicate the root
  // `llms.txt` applies via its `kind === "version"` skip (hidden versions
  // are a subset of `others`, so this covers them too).
  const versionSlugs = new Set(versions?.others ?? []);
  const included = entries.filter(
    (item) =>
      isDiscoverable(item.entry) &&
      (item.collection === PRIMARY_COLLECTION ||
        !versionSlugs.has(resolveCollectionSlug(item.collection, versions))),
  );

  const apiCollections = new Set(await loadApiCollections());
  // Blocks follow the sidebar's reading order, as the indexes do.
  const mountContext = await loadMountContext();
  const position = llmsSidebarPosition({
    tree: await buildStructuralTree(),
    apiMounts: new Map([...apiCollections].map((collection) => [collection, resolveCollectionPrefix(collection, mountContext)])),
    apiNavOrder: await apiNavOrderOf(entries, apiCollections),
    apiLandings: await apiLandingsOf(apiCollections),
    apiUrls: new Map(
      [...apiCollections].map((collection) => [
        collection,
        included.filter((item) => item.collection === collection).map((item) => item.url),
      ]),
    ),
  });
  const blocks = await Promise.all(
    included.map(async (item) => {
      const placed = position({ collection: item.collection, id: item.entry.id, url: item.url });
      const block = {
        title: item.title,
        description: item.description,
        url: item.url,
        markdownUrl: item.markdownUrl,
        markdown: await renderIndexedEntryMarkdown(item, { base: options?.base }),
        ...(placed !== undefined ? { position: placed } : {}),
      };
      return apiCollections.has(item.collection) ? apiLlmsFullBlock(block) : block;
    }),
  );

  // The header links /llms.txt only where a route of the site serves it.
  const publishes = await publishedAgentUrls();
  return buildLlmsFullMarkdown(blocks, {
    title: config.title,
    description: config.description,
    site: config.site,
    base: options?.base,
    ...(publishes("/llms.txt") ? {} : { index: null }),
  });
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

/**
 * Build the sidebar tree for the given current path, scoped to the
 * top-level section containing that page.
 *
 * Reads `sidebar` from the user's nimbus.config. If `sidebar.items` is set,
 * resolves config-driven sidebar. Otherwise auto-generates from filesystem
 * (i.e. the `docs` collection's entry IDs).
 *
 * Returned shape depends on `sidebar.scope` in `nimbus.config.ts`:
 *   - `"full"` (default) — every top-level item on every page.
 *   - `"section"` — only the current top-level section's children. Use
 *     the header section-tab strip (via `getSidebarSections`) for
 *     cross-section nav when this mode is on.
 *
 * **Versioning awareness.** When the page is in a version collection
 * (`docs-<v>` where `<v>` is in `versions.others`), pass `collection` as
 * the second argument. The sidebar build will swap any
 * `{ autogenerate: { collection: "docs" } }` items to autogenerate from
 * that version's collection instead, and treat it as the primary for
 * the build. Without this, version pages render the current-version
 * sidebar and prev/next derives from the wrong tree.
 *
 * @param currentSlug - The current page's URL path (e.g. "/getting-started").
 *                     Used to set `isCurrent` on matching links and to pick
 *                     which top-level section to surface when scoping.
 * @param options.collection - The current page's Astro collection ID.
 *                     Pass `entry.collection` from your route.
 */
export async function getSidebar(
  currentSlug: string,
  options?: { collection?: string; transform?: SidebarTransform },
): Promise<SidebarItem[]> {
  currentSlug = withoutHtmlExtension(currentSlug);
  const config = await loadNimbusConfig();
  const structural = await buildStructuralTree(options?.collection);

  // 1. Scope + materialize.
  let tree: SidebarItem[];
  if (config.sidebar?.scope === "section") {
    tree = scopeToCurrentSection(structural, currentSlug);
  } else {
    tree = cloneSidebarTree(structural);
    markActiveState(tree, currentSlug);
  }

  // 2. Isolate further to a boundary sub-tree (if configured). Runs after
  //    scope, over the already-materialized (mutable) tree.
  const overviewLabel =
    config.sidebar?.indexDisplay === "overview-leaf"
      ? typeof config.sidebar.overviewLabel === "string"
        ? config.sidebar.overviewLabel
        : "Overview"
      : undefined;
  const boundaries = config.sidebar?.isolate?.boundaries;
  if (boundaries && boundaries.length > 0) {
    tree = isolateToBoundary(tree, currentSlug, boundaries, overviewLabel);
  }

  // 3. Consumer transform (call-site). Ctx is derived read-only from the
  //    frozen structural tree.
  if (options?.transform) {
    const ctx = deriveTransformCtx(structural, currentSlug);
    tree = await options.transform({ tree, currentSlug, ...ctx });
  }

  // 4. Overview-leaf display mode (opt-in) — runs last so it sees the
  //    transform's output (e.g. badges keyed off `indexHref`) and only
  //    reshapes this returned tree, never the cached structural one.
  if (overviewLabel !== undefined) {
    const sectionSlug = currentSlug.split("/").filter(Boolean)[0] ?? "";
    tree = applyOverviewLeaf(tree, sectionSlug, overviewLabel);
  }

  return tree;
}

/**
 * Derive one section per top-level group in the sidebar — used by
 * `Header.astro` to render the section tab strip (and by any other
 * cross-section navigation).
 *
 * Reads the un-scoped tree so every section is visible, then collapses
 * each top-level group to `{ label, href, isActive }`.
 *
 * Accepts the same `collection` option as `getSidebar` so version pages
 * see version-scoped section tabs.
 */
export async function getSidebarSections(
  currentSlug: string,
  options?: { collection?: string },
): Promise<SidebarSection[]> {
  // Read-only over the frozen structural tree — no per-page clone. Active
  // state is computed from `currentSlug` inside `deriveSidebarSections`.
  currentSlug = withoutHtmlExtension(currentSlug);
  const tree = await buildStructuralTree(options?.collection);
  return deriveSidebarSections(tree, currentSlug);
}

// A path that matches no real href, so the cached tree is built with every
// active flag inert; flags are stamped per page by `markActiveState`.
const NO_ACTIVE_PATH = "\u0000__nimbus_structural__";

// Structural tree cached per effective-primary (the only input that changes
// the tree's shape). Cached in dev too — rebuilding the full nav per request
// makes dev unusably slow on large trees; the dev server clears it on content
// change via `clearNavCaches`.
const structuralTreeCache = new Map<string, SidebarItem[]>();

/** Drop all nav caches (dev content-change invalidation). */
export function clearNavCaches(): void {
  structuralTreeCache.clear();
  indexedEntriesCache.clear();
  clearValidInternalLinksCache();
  clearContentCaches();
}

// In `astro dev`, pages render in a module runner (Node's, or workerd's) with
// its own copy of these caches. Astro tells each runner when the content store
// changes, and clears its own route cache on the same event.
(import.meta as { hot?: { on(event: string, cb: () => void): void } }).hot?.on(
  "astro:content-changed",
  clearNavCaches,
);

function deepFreeze(items: readonly SidebarItem[]): void {
  for (const item of items) {
    if (item.type === "group") deepFreeze(item.children);
    Object.freeze(item);
  }
  Object.freeze(items);
}

/**
 * Build the un-scoped, un-marked sidebar tree, cached per effective-primary
 * collection. Callers needing active-state clone it and run `markActiveState`
 * (never mutate the cache).
 *
 * When `pageCollection` is a registered version collection (`docs-<v>`), that
 * collection becomes the primary: autogen items referencing `docs` are
 * rewritten to it and `primaryPrefix` is set, so version pages get the right
 * tree and prev/next ordering.
 */
async function buildStructuralTree(
  pageCollection?: string,
): Promise<SidebarItem[]> {
  const runtimeConfig = await loadNimbusConfig();
  const versions = await getVersions();
  const mountContext = await loadMountContext();

  // Resolve the effective "primary" collection for THIS sidebar build.
  // For pages in a non-current version collection, the primary IS that
  // collection (the sidebar should walk docs-v0, not docs).
  let effectivePrimary = PRIMARY_COLLECTION;
  let primaryPrefix = "";
  if (
    versions &&
    pageCollection &&
    pageCollection.startsWith("docs-") &&
    versions.others.includes(pageCollection.slice("docs-".length))
  ) {
    effectivePrimary = pageCollection;
    primaryPrefix = resolveCollectionPrefix(pageCollection, mountContext);
  }

  const cached = structuralTreeCache.get(effectivePrimary);
  if (cached) return cached;

  // Rewrite sidebar items so `{ autogenerate: { collection: "docs" } }`
  // becomes `{ autogenerate: { collection: "docs-v0" } }` on v0 pages.
  // Items that name a different collection (api, blog) are untouched —
  // they keep their global scope.
  // Cast at the boundary: `runtimeConfig.sidebar?.items` is `unknown[] | undefined`
  // because runtimeConfig is loaded through a virtual module whose data is
  // already Zod-validated at integration setup (`validateNimbusConfig`).
  // The cast restores the shape downstream functions expect.
  const rewrittenItems = (
    effectivePrimary !== PRIMARY_COLLECTION
      ? rewriteSidebarItemsForVersion(
          runtimeConfig.sidebar?.items,
          effectivePrimary,
        )
      : runtimeConfig.sidebar?.items
  ) as Parameters<typeof collectSidebarCollectionRefs>[0];

  const referenced = collectSidebarCollectionRefs(rewrittenItems);
  // A site without `docs` doesn't query it, unless its sidebar reads it.
  const skipPrimary =
    effectivePrimary === PRIMARY_COLLECTION &&
    !referenced.includes(PRIMARY_COLLECTION) &&
    !sidebarReadsPrimary(rewrittenItems) &&
    (await loadPrimaryCollectionAbsent());
  const collections = [
    ...(skipPrimary ? [] : [effectivePrimary]),
    ...referenced.filter((c) => c !== effectivePrimary),
  ];
  const nestedCandidates =
    effectivePrimary === PRIMARY_COLLECTION
      ? await nestedCollectionCandidates(collections, versions?.others ?? [], mountContext)
      : [];
  const [entriesByCollection, nestedEntries] = await Promise.all([
    getVisibleEntriesByCollection(collections),
    getVisibleEntriesByCollection(nestedCandidates),
  ]);
  const tree = buildSidebarTree(
    // Cast: `astro:content` `CollectionEntry<string>` has `data: Record<string, unknown>`
    // in our stub; sidebar.ts's local `CollectionEntry` shapes `data` with `title`
    // required. Runtime entries always carry `title` (schema-enforced); the cast
    // documents that guarantee. `unknown` bridge is required because the two
    // CollectionEntry shapes don't structurally overlap on the `data` field.
    entriesByCollection as unknown as Parameters<typeof buildSidebarTree>[0],
    effectivePrimary,
    NO_ACTIVE_PATH,
    runtimeConfig.sidebar
      ? { ...runtimeConfig.sidebar, items: rewrittenItems }
      : undefined,
    primaryPrefix,
    new Set([
      ...(runtimeConfig.api ?? []).map((api) => resolveCollectionPrefix(api.collection, mountContext)).filter(Boolean),
      ...(versions?.others ?? []).map((version) => `/${version}`),
      ...collections.map((collection) => resolveCollectionPrefix(collection, mountContext)).filter(Boolean),
    ]),
    (collection) => resolveCollectionPrefix(collection, mountContext),
    nestedCandidates.map((collection) => ({
      collection,
      mount: resolveCollectionPrefix(collection, mountContext),
      entries: nestedEntries[collection] as unknown as NestedCollection["entries"],
    })),
  );

  // Frozen because it's shared across pages and its nodes reach user
  // `resolveLabel` via `getBreadcrumbs`; consumers clone before stamping.
  deepFreeze(tree);
  structuralTreeCache.set(effectivePrimary, tree);
  return tree;
}

/**
 * Page collections served two or more segments deep that the sidebar config
 * doesn't place: the structural tree puts each inside the autogenerated folder
 * its URL is in. API collections and docs versions keep their own navigation.
 */
async function nestedCollectionCandidates(
  referenced: readonly string[],
  versions: readonly string[],
  mountContext: MountContext,
): Promise<string[]> {
  const [indexed, api] = await Promise.all([loadIndexedCollections(), loadApiCollections()]);
  return indexed.filter(
    (collection) =>
      !referenced.includes(collection) &&
      !api.includes(collection) &&
      !versions.some((version) => collection === `docs-${version}`) &&
      resolveCollectionPrefix(collection, mountContext).split("/").filter(Boolean).length >= 2,
  );
}


/**
 * Resolve prev/next links for the current page.
 *
 * Walks the flattened sidebar; returns the surrounding entries. Honors
 * `prev`/`next` frontmatter overrides if provided.
 *
 * When an override uses the object form with an internal `link`
 * (e.g. `prev: { link: "/getting-started" }`), the link is validated
 * against every visible content entry's URL at build time. A pointer
 * to a missing page fails the build with a clear error — the same
 * staleness-detection mechanism used for `previousSlug` in versioning.
 * The string form (`prev: "Custom label"`) is a label-only override
 * and doesn't go through link validation.
 */
export async function getPrevNext(
  currentSlug: string,
  options?: {
    overrides?: PrevNextOverrides;
    sidebarTree?: SidebarItem[];
  },
): Promise<PrevNext> {
  currentSlug = withoutHtmlExtension(currentSlug);
  const tree = options?.sidebarTree ?? (await getSidebar(currentSlug));
  // Build the set of valid internal route keys (slashless) from indexed
  // entries so object-form `prev: { link: "/x" }` overrides fail loudly
  // when the target doesn't exist. The set holds route keys, not browser
  // hrefs, so a `/cli`, `/cli/`, or `/cli/?ref=x` override all resolve
  // to the same canonical entry. Cheap: indexed entries are cached per
  // build.
  const indexed = await getIndexedEntries();
  const validInternalLinks = getValidInternalLinks(indexed);
  return buildPrevNext(
    currentSlug,
    tree,
    options?.overrides,
    validInternalLinks,
  );
}

/**
 * Build the breadcrumb trail from the active node's ancestry in the nav
 * tree. Labels come from nav nodes, hrefs from each node's landing — so a
 * section crumb links to its real landing page and segments with no node
 * never appear. Index-less folders render as non-interactive crumbs.
 *
 * - `collection` — the page's Astro collection; pass `entry.collection` so
 *   versioned pages get version-prefixed hrefs.
 * - `root` — the leading crumb (default `{ label: "Home", href: "/" }`).
 * - `resolveLabel` — override a crumb label, or return `null` to drop it.
 *
 * A page with no node in the tree takes the trail of the deepest node above
 * its URL, then a crumb for each page between there and itself, titled like
 * the page; with no such node, every crumb comes from the URL.
 */
export async function getBreadcrumbs(
  currentSlug: string,
  options?: { collection?: string } & BreadcrumbOptions,
): Promise<Breadcrumb[]> {
  currentSlug = withoutHtmlExtension(currentSlug);
  // `findActivePath` matches by href, so the un-marked tree suffices (no clone).
  const tree = await buildStructuralTree(options?.collection);
  const root = options?.root ?? { label: "Home", href: "/" };
  const trail = async (path: SidebarItem[]) => {
    const labels = await Promise.all(
      path.map((node) =>
        Promise.resolve(options?.resolveLabel?.({ node, slug: currentSlug })),
      ),
    );
    return assembleBreadcrumbs(root, path, labels);
  };
  const path = findActivePath(tree, currentSlug);
  if (path.length > 0) return trail(path);

  const parts = currentSlug.split("/").filter(Boolean);
  for (let depth = parts.length - 1; depth > 0; depth--) {
    const ancestry = findActivePath(tree, `/${parts.slice(0, depth).join("/")}`);
    if (ancestry.length === 0) continue;
    const titles = pageTitles(await getIndexedEntries());
    const below = parts.slice(depth).flatMap((part, i) => {
      const key = `/${parts.slice(0, depth + i + 1).join("/")}`;
      const last = depth + i + 1 === parts.length;
      const title = titles.get(key);
      return title !== undefined || last ? [{ label: title ?? segmentLabel(part), href: toDocumentHref(key) }] : [];
    });
    return composeRouteBreadcrumbs(await trail(ancestry), below);
  }
  const mount = options?.collection ? resolveCollectionPrefix(options.collection, await loadMountContext()) : "";
  return breadcrumbsFromUrl(currentSlug, options?.root?.label ?? "Home", mount);
}

const pageTitleCache = new WeakMap<readonly IndexedEntry[], Map<string, string>>();

function pageTitles(indexed: readonly IndexedEntry[]): Map<string, string> {
  let titles = pageTitleCache.get(indexed);
  if (!titles) {
    titles = new Map(indexed.map((item) => [toRouteKey(item.url), item.title]));
    pageTitleCache.set(indexed, titles);
  }
  return titles;
}

/** Resolves a section's display titles. May be async. */
export type SectionTitleResolver = (ctx: {
  sectionSlug: string;
  module?: string;
  indexEntryId?: string;
}) => SectionTitle | undefined | Promise<SectionTitle | undefined>;

/** A section's rail and breadcrumb titles, which may differ. */
export interface SectionTitle {
  rail?: string;
  breadcrumb?: string;
}

/**
 * Resolve a section's display title(s) for the current page, decoupled so
 * the rail header and the breadcrumb can differ.
 *
 * Derives `sectionSlug` (seg0) and `module` (seg1) from the slug and passes
 * them to a caller-supplied resolver. The resolver is an argument rather
 * than config because config is JSON-serialized and cannot carry functions.
 * `indexEntryId` is currently always `undefined`.
 */
export async function getSectionTitle(
  currentSlug: string,
  resolve: SectionTitleResolver,
): Promise<SectionTitle | undefined> {
  const segs = withoutHtmlExtension(currentSlug).split("/").filter(Boolean);
  const sectionSlug = segs[0];
  if (!sectionSlug) return undefined;
  return resolve({ sectionSlug, module: segs[1], indexEntryId: undefined });
}

export interface RouteNavigationOptions {
  /** The current route's pathname. */
  path: string;
  /** A real nav node URL to mark active and end the ancestry trail at. */
  section: string;
  /** Crumbs appended after the section trail; a leaf with no href is current. */
  trail?: Breadcrumb[];
  /** When `false` (default), prev/next is omitted. */
  prevNext?: boolean;
  /** The page's collection, for version-prefixed hrefs. */
  collection?: string;
  /** Forwarded to the internal breadcrumb build. */
  resolveLabel?: BreadcrumbOptions["resolveLabel"];
}

export interface RouteNavigation {
  breadcrumbs: Breadcrumb[];
  sidebar: SidebarItem[];
  /** The href marked active in the sidebar (the `section`). */
  activeHref: string;
  prevNext?: PrevNext;
}

/**
 * Navigation (breadcrumbs, sidebar active-state, optional prev/next) for a
 * data-driven route with no content entry of its own — e.g. a catalog page
 * under `src/pages/[...].astro`.
 *
 * Builds the breadcrumb trail to `section` (a real nav node) and appends
 * `trail` (the leaf). The sidebar is built with `section` as the active
 * path, so the section node highlights even though the leaf is not in the
 * tree — the leaf is never injected, keeping the tree and prev/next clean.
 */
export async function getRouteNavigation(
  options: RouteNavigationOptions,
): Promise<RouteNavigation> {
  const {
    section,
    trail = [],
    prevNext = false,
    collection,
    resolveLabel,
  } = options;

  const sidebar = await getSidebar(section, { collection });
  const sectionCrumbs = await getBreadcrumbs(section, {
    collection,
    resolveLabel,
  });
  const breadcrumbs = composeRouteBreadcrumbs(sectionCrumbs, trail);

  let pn: PrevNext | undefined;
  if (prevNext) {
    pn = await getPrevNext(section, { sidebarTree: sidebar });
  }

  return { breadcrumbs, sidebar, activeHref: section, prevNext: pn };
}

/**
 * Build an edit URL for a content entry using `config.editPattern`.
 *
 * `{path}` is replaced with the entry's source path when Astro provides it,
 * falling back to the default docs collection path convention.
 *
 * An entry read from a content source (`docsCollection({ source })`) uses
 * that source's `editPattern` instead: `{path}` is the file's path inside the
 * repository and `{ref}` the configured ref. Without one, no edit URL.
 */
export async function getEditUrl(entry: {
  id: string;
  filePath?: string;
}): Promise<string | undefined> {
  const runtimeConfig = await loadNimbusConfig();
  const path = entry.filePath ?? `src/content/docs/${entry.id}.mdx`;

  const remote = parseContentSourcePath(path);
  if (remote) {
    const source = runtimeConfig.sources?.[remote.name];
    if (!source?.editPattern) return undefined;
    return source.editPattern.replaceAll("{path}", remote.path).replaceAll("{ref}", source.ref);
  }

  if (!runtimeConfig.editPattern) return undefined;
  return runtimeConfig.editPattern.replace("{path}", path);
}

/**
 * Resolve a content entry's `lastUpdated` date from `git log`.
 *
 * Reads the author date (`%aI`) of the most recent commit that touched
 * the entry's source file. Author date is stable across rebases — the
 * value reflects when the content was actually changed, not when the
 * commit happened to land in this branch.
 *
 * Returns `undefined` when git can't answer (no `.git`, shallow clone,
 * file untracked, command not on PATH, etc.) so the caller can chain a
 * fallback:
 *
 *   const lastUpdated = entry.data.lastUpdated ?? await getLastUpdated(entry);
 *
 * Frontmatter always wins. Per-process cached so repeated calls for
 * the same entry don't re-spawn `git`.
 *
 * Production note: most CI/CD systems do shallow clones by default
 * (Vercel, Cloudflare Pages, GitHub Actions checkout@v4) — set
 * `fetch-depth: 0` to make full history available, otherwise git
 * returns nothing and the helper falls back to frontmatter or nothing.
 */
export async function getLastUpdated(entry: {
  id: string;
  filePath?: string;
}): Promise<Date | undefined> {
  const path = entry.filePath ?? `src/content/docs/${entry.id}.mdx`;
  const { getLastUpdatedFromGit } =
    await import("./_internal/git-last-updated.js");
  return getLastUpdatedFromGit(path);
}

/**
 * Filter heading list to the configured min/max heading levels.
 *
 * @param headings - Raw `headings` from Astro's `render(entry)` return value.
 * @param options - Override min/max heading levels. Defaults: min=2, max=3.
 */
export function getTOC(
  headings: { depth: number; text: string; slug: string }[],
  options?: { minHeadingLevel?: number; maxHeadingLevel?: number },
): TOCItem[] {
  return getHeadings(headings, options);
}

// ---------------------------------------------------------------------------
// Page composition helpers
// ---------------------------------------------------------------------------

import type { AstroGlobal, GetStaticPaths } from "astro";

/** What page resolution reads from a page's `Astro` or an endpoint's context. */
type RouteContext = Pick<AstroGlobal, "locals" | "props" | "params" | "url" | "routePattern" | "request">;

function pageResolutionContext(astro: RouteContext): PageResolutionContext {
  const audience = (
    astro.locals as {
      nimbus?: { audience?: NonNullable<ProjectionContext["audience"]> };
    }
  ).nimbus?.audience;
  return {
    props: astro.props as Record<string, unknown>,
    params: astro.params,
    url: astro.url,
    routePattern: astro.routePattern,
    projection: audience ? { audience } : undefined,
  };
}

let collectionsByRouteFolder: Promise<Map<string, string>> | undefined;

/** The page collection a request route's folder serves, from the route map the build resolved. */
async function getCollectionAt(folder: string): Promise<string | undefined> {
  collectionsByRouteFolder ??= Promise.all([loadIndexedCollections(), loadMountContext()]).then(
    ([collections, context]) => collectionsByFolder(collections, context),
  );
  return (await collectionsByRouteFolder).get(folder);
}

async function resolveAstroProsePage(
  astro: AstroGlobal,
  collection: string | undefined,
): Promise<PageResolution<ProsePage>> {
  const context = pageResolutionContext(astro);
  const result = await resolveProsePage(
    context,
    { collection },
    {
      getVisibleEntry: getVisibleEntry as (
        collection: string,
        id: string,
        ctx?: ProjectionContext,
      ) => Promise<import("astro:content").CollectionEntry<string> | null>,
      getVersions,
      getCollectionAt,
      warn: runtimeWarn,
      async render(entry) {
        const { render } = await import("astro:content");
        let rendered: Awaited<ReturnType<typeof render>>;
        try {
          rendered = await render(entry);
        } catch (error) {
          throw new Error(
            `nimbus-docs: failed to render prose entry "${entry.collection}:${entry.id}".`,
            { cause: error },
          );
        }
        const { Content, headings } = rendered;
        const { getPreparedHeadings } =
          await import("./_internal/prepared-headings.js");
        const prepared = await getPreparedHeadings(entry.collection, entry.id);
        if (prepared) return { Content, headings: prepared };
        return { Content, headings };
      },
    },
  );
  return result;
}

type ProsePageProps<C extends string> = {
  entry: import("astro:content").CollectionEntry<C>;
  Content: import("astro/runtime/server/index.js").AstroComponentFactory;
  headings: { depth: number; text: string; slug: string }[];
  /** Same as {@link IndexedEntry.markdownUrl}. */
  markdownUrl: string | undefined;
  /** Same as {@link IndexedEntry.sourceUrl}. */
  sourceUrl: string | undefined;
  /** Same as {@link IndexedEntry.ogImageUrl}. */
  ogImageUrl: string;
};

function proseResolutionResponse(
  astro: AstroGlobal,
  result: Exclude<PageResolution<ProsePage>, { status: "found" }>,
): Response {
  if (result.status === "redirect") {
    return astro.redirect(result.location, result.permanent ? 308 : 307);
  }
  return new Response(null, {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/**
 * Routing a collection through Nimbus requires a page collection — one made
 * with `docsCollection()`, `componentsCollection()`, `withNimbusMarkdown()`,
 * or registered under `api`. Everything else is plain Astro data; routing it
 * here fails the build (or the request-rendered route) with the fix.
 */
async function assertPageCollection(collection: string): Promise<void> {
  const pageCollections = await loadIndexedCollections();
  if (pageCollections.includes(collection)) return;
  throw new Error(notAPageCollectionMessage(collection));
}

async function resolveProseRoute<C extends string>(
  astro: AstroGlobal,
  collection: string | undefined,
  missingPropsMessage: string,
): Promise<ProsePageProps<C> | Response> {
  const entry = (
    astro.props as {
      entry?: import("astro:content").CollectionEntry<C>;
    }
  ).entry;
  if (!entry && astro.isPrerendered !== false) {
    throw new Error(missingPropsMessage);
  }
  const result = await resolveAstroProsePage(astro, collection);
  if (result.status !== "found") return proseResolutionResponse(astro, result);
  const { entry: found, Content, headings } = result.page;
  await assertPageCollection(found.collection);
  await assertRouteServesCollection(found.collection, astro.routePattern);
  const { markdownUrl, sourceUrl, ogImageUrl } = pageUrls(
    resolveCollectionPrefix(found.collection, await loadMountContext()),
    found,
    await publishedAgentUrls(),
  );
  return {
    entry: found as import("astro:content").CollectionEntry<C>,
    Content,
    headings,
    markdownUrl,
    sourceUrl,
    ogImageUrl,
  };
}

/**
 * `getStaticPaths` implementation for a docs catch-all route.
 *
 * Returns one path per visible entry in the `docs` collection. Drafts are
 * filtered in production. Each path passes `{ entry }` as props so the
 * page component can access it via `getDocsPageProps(Astro)`.
 *
 * Each path carries a `cacheKey` for Astro's experimental incremental build:
 * the entry's `digest` plus a digest of the collection's navigation tree,
 * which the sidebar, breadcrumbs and prev/next links are drawn from, so a
 * sibling's rename rebuilds the pages that show it, and a digest of the
 * page's headings and the API links and operations it shows. An entry without
 * a `digest` gets no key and is rendered every build. This is a no-op when
 * `experimental.incrementalBuild` is not enabled in `astro.config.ts`.
 *
 * Usage:
 *
 *   // src/pages/[...slug].astro
 *   export const prerender = true;
 *   export const getStaticPaths = getDocsStaticPaths;
 *
 * A route that draws from other inputs appends its own digest, keeping an
 * undefined key undefined:
 *
 *   export const getStaticPaths: GetStaticPaths = async (options) =>
 *     (await getDocsStaticPaths(options)).map((path) => ({
 *       ...path,
 *       cacheKey: path.cacheKey && `${path.cacheKey}:${myDigest}`,
 *     }));
 *
 * The entry's `id` is the slug, with a trailing `index` dropped. So
 * `docs/index.mdx` → `/`, `docs/guides/index.mdx` → `/guides`, and
 * `docs/guides/setup.mdx` → `/guides/setup`. A static `pages/index.astro`
 * also claims `/`, so a site keeps one or the other.
 */
export const getDocsStaticPaths: GetStaticPaths = async () => {
  // Docs-specific helper: always reads the `docs` collection; other
  // collections use getCollectionStaticPaths. A site whose content.config.ts
  // declares no `docs` keeps the starter's route with nothing to serve, so its
  // URLs are 404s. A `docs` that's declared but isn't a page collection is
  // still an error.
  if (await loadPrimaryCollectionAbsent()) return [];
  await assertPageCollection(PRIMARY_COLLECTION);
  return collectionPaths(PRIMARY_COLLECTION, await getVisibleEntries(["docs"]));
};

async function collectionPaths(collection: string, entries: Awaited<ReturnType<typeof getVisibleEntries>>) {
  const nav = await shortDigest(await buildStructuralTree(collection));
  // The dev server never reuses a page, and reads headings one page at a time.
  const partials = import.meta.env?.DEV ? undefined : await shortDigest(await partialsApiContent());
  return Promise.all(
    entries.map(async (entry) => ({
      params: { slug: entryRouteKey(entry.id) },
      props: { entry },
      cacheKey:
        entry.digest == null || !partials ? undefined : `${entry.digest}:${nav}:${await sharedDataDigest(entry, partials)}`,
    })),
  );
}

async function shortDigest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * What a page shows of the modules `incremental-content-data.ts` keeps out of
 * its route's dependency hash. Any partial may reach any page, so what the
 * partials show counts for every page.
 */
async function sharedDataDigest(entry: ApiContentEntry & { collection: string; id: string }, partials: string): Promise<string> {
  const { getPreparedHeadings } = await import("./_internal/prepared-headings.js");
  return shortDigest([await getPreparedHeadings(entry.collection, entry.id), await apiContentOf(entry), partials]);
}

type ApiContentEntry = Parameters<typeof renderEntryAsMarkdown>[0];

/** The API links and operations an entry's body names, as they resolve now. */
async function apiContentOf(entry: ApiContentEntry): Promise<unknown[]> {
  const content: unknown[] = [];
  if (entry.body && hasCitation(entry.body)) {
    const { loadCitationIndex } = await import("./_internal/api/load-citation-index.js");
    const citationIndex = await loadCitationIndex();
    content.push(resolveCitations(entry.body, { mode: "derived", citationIndex }).code);
  }
  try {
    const targets = await coordinateTargetsOf(entry);
    if (targets) content.push([...targets]);
  } catch {
    // Rendering the page reports it, naming the page.
    content.push("unresolved");
  }
  return content;
}

async function partialsApiContent(): Promise<unknown[]> {
  const { getCollection } = await import("astro:content");
  const collections = await Promise.all((await loadPartialCollections()).map((name) => getCollection(name)));
  const content = await Promise.all(collections.flat().map(apiContentOf));
  return content.filter((shown) => shown.length > 0);
}

/**
 * Read the current entry from `Astro.props`, render it, and return the
 * pieces a docs page needs: the typed entry, the renderable `<Content />`
 * component, the headings list (for TOC generation), and the page's
 * `markdownUrl`, `sourceUrl`, and `ogImageUrl` (see {@link IndexedEntry}).
 *
 * Headings from public `<Render file="..." />` partials are recursively
 * merged at build time and loaded as compact prepared data.
 *
 * Pass the page's `Astro` global. Throws if `Astro.props.entry` is missing,
 * which indicates the page didn't wire `getDocsStaticPaths` (or a custom
 * equivalent) correctly.
 *
 * Usage:
 *
 *   const { entry, Content, headings, markdownUrl } = await getDocsPageProps(Astro);
 *
 * Configure custom partial IDs through `markdown.partialResolver` on the Nimbus
 * integration so the resolver stays out of request-time Worker bundles.
 */
export function getDocsPageProps(astro: AstroGlobal): Promise<ProsePageProps<"docs">>;
export async function getDocsPageProps(astro: AstroGlobal, ...extra: unknown[]): Promise<ProsePageProps<"docs">> {
  rejectBadPageHelperArgument("getDocsPageProps", extra[0]);
  rejectExtraArguments("getDocsPageProps", "(Astro)", extra.length > 1 ? extra : []);
  const page = await resolveProseRoute<"docs">(
    astro,
    PRIMARY_COLLECTION,
    "getDocsPageProps(): expected `entry` in Astro.props. " +
      "Ensure your route uses `getStaticPaths = getDocsStaticPaths` " +
      "(or passes an entry via custom getStaticPaths).",
  );
  if (page instanceof Response) {
    throw new Error(
      `getDocsPageProps(): could not resolve request path "${astro.url.pathname}". ` +
        "Use getDocsPage(Astro) in request-rendered routes to preserve the 404 response.",
    );
  }
  return page;
}

export function getDocsPage(astro: AstroGlobal): Promise<ProsePageProps<"docs"> | Response>;
export function getDocsPage(astro: AstroGlobal, ...extra: unknown[]): Promise<ProsePageProps<"docs"> | Response> {
  rejectBadPageHelperArgument("getDocsPage", extra[0]);
  rejectExtraArguments("getDocsPage", "(Astro)", extra.length > 1 ? extra : []);
  return resolveProseRoute(
    astro,
    PRIMARY_COLLECTION,
    "getDocsPageProps(): expected `entry` in Astro.props. " +
      "Ensure your route uses `getStaticPaths = getDocsStaticPaths` " +
      "(or passes an entry via custom getStaticPaths).",
  );
}

/**
 * Resolve a docs route's layout flags: merge the site-wide feature toggles with
 * per-page frontmatter into the single source of truth for whether a page gets
 * a sidebar / TOC column, so layouts stay presentational.
 */
export async function getRouteFlags(entry: {
  data: { mode?: string; sidebar?: unknown; tableOfContents?: unknown };
}): Promise<{ sidebar: boolean; tableOfContents: boolean }> {
  const config = await loadNimbusConfig();
  const isCustom = entry.data.mode === "custom";
  return {
    sidebar:
      !isCustom &&
      config.features?.sidebar !== false &&
      entry.data.sidebar !== false,
    tableOfContents:
      !isCustom &&
      config.features?.tableOfContents !== false &&
      entry.data.tableOfContents !== false,
  };
}

/**
 * `getStaticPaths` implementation for a catch-all route over a non-primary
 * collection (`api`, `blog`, …). Companion to `getDocsStaticPaths`.
 *
 * Returns one path per visible entry in the named collection. Drafts are
 * filtered in production (same rule as `getDocsStaticPaths`). Each path
 * passes `{ entry }` as props for `getCollectionPageProps()`.
 *
 * Each path carries a `cacheKey` for Astro's experimental incremental build,
 * built as in {@link getDocsStaticPaths}.
 *
 * Usage:
 *
 *   // src/pages/api/[...slug].astro
 *   export const prerender = true;
 *   export const getStaticPaths = getCollectionStaticPaths("api");
 *
 * The collection is served where the route file is: this route at
 * `src/pages/products/sdk/[...slug].astro` serves it at `/products/sdk`, and
 * every URL Nimbus builds for it follows. Pass the name as a string literal
 * in the route's exported `getStaticPaths`, so the build can read it.
 */
export function getCollectionStaticPaths(collection: import("astro:content").CollectionKey | (string & {})): GetStaticPaths {
  return async (options) => {
    await assertRouteServesCollection(collection, options?.routePattern);
    await assertPageCollection(collection);
    return collectionPaths(collection, await getVisibleEntries([collection]));
  };
}

/**
 * A route serving a collection from a folder it isn't served from builds
 * pages that nothing links to. Checked from `getStaticPaths`, whose options
 * carry the route's pattern (without `base`), and again when the page
 * renders, from `Astro.routePattern`, which a wrapper can't drop. A route
 * whose folder is dynamic isn't checked.
 */
async function assertRouteServesCollection(
  collection: string,
  routePattern: string | undefined,
  helper = "getCollectionStaticPaths",
): Promise<void> {
  const folder = routePattern === undefined ? undefined : routeFolder(routePattern);
  if (folder === undefined) return;
  const context = await loadMountContext();
  const record = context.routes.get(collection);
  const served = resolveCollectionPrefix(collection, context);
  const allowed = new Set([
    served,
    resolveCollectionPrefix(collection, { versions: context.versions, routes: NO_ROUTES }),
    ...(record?.aliases ?? []),
  ]);
  // Request rendering serves a docs version's `/v1/…` pages through the root route.
  if (context.versions?.others.some((version) => collection === `${PRIMARY_COLLECTION}-${version}`)) allowed.add("");
  if (allowed.has(folder)) return;
  const unread = (await loadUnreadCollectionRoutes()).find((route) => route.folder === folder);
  const servedFrom = record?.file ?? (served || "/");
  throw new Error(
    (unread
      ? `nimbus-docs: Nimbus couldn't read the getStaticPaths in ${unread.file}, so "${collection}" is still served from ` +
        `${servedFrom}. Export it as \`export const getStaticPaths = ${helper}("${collection}")\`, return the helper's ` +
        `paths from getStaticPaths itself, or pass the name to the page helper, ` +
        `\`${helper === "getApiStaticPaths" ? "getApiRoute" : "getCollectionPage"}(Astro, "${collection}")\`. ` +
        `Use a string literal or an exported const holding one.`
      : `nimbus-docs: the route under ${folder || "/"} serves collection "${collection}", but "${collection}" is served from ` +
        `${servedFrom}. Call ${helper}("${collection}") in the route file's exported getStaticPaths, or move the route.`) +
      ` See ${COLLECTION_URLS_DOCS}.`,
  );
}

/**
 * Read the current entry from `Astro.props`, render it, and return the
 * pieces a docs-style page needs — typed for an arbitrary collection.
 *
 * Companion to `getCollectionStaticPaths`. Use this in routes mounted at
 * non-primary collections (`api`, `blog`, …) instead of `getDocsPageProps`,
 * which is typed to the `docs` collection.
 *
 * Headings from public `<Render file="..." />` partials are recursively
 * merged at build time. See `getDocsPageProps`.
 *
 * Pass the collection name for the entry's data shape to narrow, and so a
 * request-rendered route away from the collection's default URL names it:
 *
 *   const { entry, Content, headings } = await getCollectionPageProps(Astro, "sdk");
 */
export function getCollectionPageProps<C extends string>(astro: AstroGlobal, collection?: C): Promise<ProsePageProps<C>>;
export async function getCollectionPageProps<C extends string>(
  astro: AstroGlobal,
  collection?: C,
  ...extra: unknown[]
): Promise<ProsePageProps<C>> {
  rejectBadPageHelperArgument("getCollectionPageProps", collection, true);
  rejectExtraArguments("getCollectionPageProps", "(Astro, collection)", extra);
  const page = await resolveProseRoute<C>(
    astro,
    collection,
    "getCollectionPageProps(): expected `entry` in Astro.props. " +
      "Ensure your route uses `getStaticPaths = getCollectionStaticPaths(<collection>)`.",
  );
  if (page instanceof Response) {
    throw new Error(
      `getCollectionPageProps(): could not resolve request path "${astro.url.pathname}". ` +
        "Use getCollectionPage(Astro) in request-rendered routes to preserve the 404 response.",
    );
  }
  return page;
}

export function getCollectionPage<C extends string>(astro: AstroGlobal, collection?: C): Promise<ProsePageProps<C> | Response>;
export function getCollectionPage<C extends string>(
  astro: AstroGlobal,
  collection?: C,
  ...extra: unknown[]
): Promise<ProsePageProps<C> | Response> {
  rejectBadPageHelperArgument("getCollectionPage", collection, true);
  rejectExtraArguments("getCollectionPage", "(Astro, collection)", extra);
  return resolveProseRoute(
    astro,
    collection,
    "getCollectionPageProps(): expected `entry` in Astro.props. " +
      "Ensure your route uses `getStaticPaths = getCollectionStaticPaths(<collection>)`.",
  );
}

/** `second` is the helper's second argument: a collection name, where the helper takes one, or nothing. */
function rejectBadPageHelperArgument(helper: string, second: unknown, takesCollection = false): void {
  if (second === undefined || (takesCollection && typeof second === "string")) return;
  if (typeof second === "string") {
    const instead = helper.replace("Docs", "Collection");
    throw new Error(
      `${helper}(Astro) always serves docs and takes no collection. ` +
        (second === PRIMARY_COLLECTION ? `Drop the argument: ${helper}(Astro).` : `For "${second}", use ${instead}(Astro, "${second}").`),
    );
  }
  throw new Error(
    `${helper}(Astro, options) was removed in Nimbus 0.13. ` +
      "Run `npx @cloudflare/nimbus-docs migrate` to move partialHeadings.resolvePartialId to the integration's markdown.partialResolver option.",
  );
}

function rejectExtraArguments(helper: string, takes: string, extra: readonly unknown[]): void {
  if (extra.length > 0) throw new Error(`${helper} takes ${takes}, but was passed ${extra.length} more argument${extra.length === 1 ? "" : "s"}.`);
}

// ---------------------------------------------------------------------------
// API reference (version-aware routing)
// ---------------------------------------------------------------------------

/** One picker-facing version of an API family. Serializable — no engine types. */
export interface ApiVersionInfo {
  /** Version id (URL segment for non-default versions). */
  version: string;
  /** Display label for the picker (defaults to `version`). */
  label: string;
  /** Whether this is the family default (owns the bare `/<collection>` URL). */
  isDefault: boolean;
  /** Maturity status, or `null` when unset. */
  status: ApiVersionStatus | null;
  /** Hidden from picker/search/sitemap; reachable by direct URL. */
  hidden: boolean;
  /** Landing URL for this version (`/<collection>` or `/<collection>/<version>`). */
  url: string;
}

/**
 * `getStaticPaths` for an API reference route, spanning every version of the
 * family. Companion to `getCollectionStaticPaths`, but version-aware: it emits
 * one path per page per version, with the version segment already joined into
 * the slug so a single `pages/<collection>/[...slug].astro` catch-all serves
 * the default at `/<collection>/...` and each other version at
 * `/<collection>/<version>/...`. Hidden versions are still generated (they stay
 * reachable by direct URL) — the picker and sitemap omit them separately.
 *
 * Each path carries `{ collection, version, coordinate }` props; render static
 * routes with `getApiPage(Astro)` and request-capable routes with
 * `getApiRoute(Astro)`.
 *
 * Usage:
 *
 *   // src/pages/api/[...slug].astro
 *   export const prerender = true;
 *   export const getStaticPaths = getApiStaticPaths("api");
 */
export function getApiStaticPaths(
  collection: import("astro:content").CollectionKey | (string & {}),
  options: ApiHomeOptions = {},
): GetStaticPaths {
  const { homeChunkSize } = options;
  return async (options) => {
    await assertRouteServesCollection(collection, options?.routePattern, "getApiStaticPaths");
    const apiCollections = await loadApiCollections();
    if (!apiCollections.includes(collection)) {
      throw new Error(
        `nimbus-docs: getApiStaticPaths("${collection}") found no matching \`api\` entry in the Nimbus config (astro.config.*).`,
      );
    }
    const entries = await getVisibleEntries([collection]);
    const paths: Array<{ params: { slug: string | undefined }; props: Record<string, unknown> }> = [];
    for (const entry of entries) {
      const data = entry.data as { coordinate?: string; version?: string };
      if (!data.coordinate) {
        throw new Error(
          `nimbus-docs: API entry "${entry.id}" in collection "${collection}" is missing its coordinate.`,
        );
      }
      const props = {
        collection,
        version: data.version ?? null,
        coordinate: data.coordinate,
        ...(homeChunkSize === undefined ? {} : { homeChunkSize }),
      };
      paths.push({ params: { slug: entry.id === "index" ? undefined : entry.id }, props });
      if (homeChunkSize === undefined || data.coordinate !== collection) continue;
      // The home's later parts, each a page of its own.
      const { page } = await renderApiEntry(undefined, collection, props.version, collection, entry);
      if (page.kind !== "api") continue;
      const { chunkApiIndex, API_HOME_PART_SEGMENT } = await import("./_internal/api/home-index.js");
      const parts = chunkApiIndex(page.index, { size: homeChunkSize }).length;
      for (let n = 2; n <= parts; n++) {
        const slug = `${entry.id === "index" ? "" : `${entry.id}/`}${API_HOME_PART_SEGMENT}/${n}`;
        paths.push({ params: { slug }, props: { ...props, homePart: n } });
      }
    }
    return paths;
  };
}

/** How the API home splits its list: `homeChunkSize` endpoints per part.
 *  Without it, the home lists every endpoint on one page. A built route passes
 *  the same value to `getApiStaticPaths` and `getApiRoute`. */
export interface ApiHomeOptions {
  homeChunkSize?: number;
}

/**
 * Read an API route's `{ collection, version, coordinate }` from `Astro.props`,
 * resolve the model for that version, and return the page + nav a route needs —
 * the one-call companion to `getApiStaticPaths`, mirroring `getDocsPageProps`.
 *
 * Collapses the per-page model→props→nav dance and normalises the `version`
 * `null`→`undefined` hand-off that `getApiModel` expects. Lives here (not on the
 * `nimbus-docs/api` seam) so the seam's runtime surface stays fixed; it reaches
 * the seam lazily, like `getApiStaticPaths`.
 *
 * Usage:
 *
 *   export const getStaticPaths = getApiStaticPaths("api");
 *   const { page, nav, collection, version, coordinate } = await getApiPage(Astro);
 *
 * `collection`/`version`/`coordinate` are echoed back so a versioned layout can
 * drive its version picker and deprecated-version banner from the same one call
 * (they originate in the route props `getApiStaticPaths` stamps).
 */
interface ApiRouteProps {
  page: import("./api/index.js").ApiPageProps;
  nav: import("./api/index.js").ApiNav;
  collection: string;
  version: string | null;
  coordinate: string;
  /** On the API home and its later parts: the part shown, and every part. */
  home?: import("./_internal/api/home-index.js").ApiHome;
}

declare const __NIMBUS_BUILD_ID__: string;
/**
 * Identifies the build that rendered a page, for the sidebar's session
 * cache: render it as `data-nb-nav-build` on each `data-nb-nav-state`
 * container, so rows cached before a deploy are never shown. Empty in dev
 * (no cache).
 */
export const navBuildId: string =
  typeof __NIMBUS_BUILD_ID__ === "string" ? __NIMBUS_BUILD_ID__ : "";
declare const __NIMBUS_THIN_API_ENTRIES__: boolean;
const THIN_API_ENTRIES =
  typeof __NIMBUS_THIN_API_ENTRIES__ !== "undefined" &&
  __NIMBUS_THIN_API_ENTRIES__;

export function getApiPage(astro: AstroGlobal, options?: ApiHomeOptions): Promise<ApiRouteProps>;
export function getApiPage(astro: AstroGlobal, collection: string, options?: ApiHomeOptions): Promise<ApiRouteProps>;
export async function getApiPage(
  astro: AstroGlobal,
  collectionOrOptions?: string | ApiHomeOptions,
  maybeOptions?: ApiHomeOptions,
  ...extra: unknown[]
): Promise<ApiRouteProps> {
  rejectExtraArguments("getApiPage", "(Astro, collection, options)", extra);
  const [collection, options] = apiRouteArguments("getApiPage", collectionOrOptions, maybeOptions);
  const props = astro.props as {
    collection?: string;
    version?: string | null;
    coordinate?: string;
  };
  if (!props.collection || !props.coordinate) {
    throw new Error(
      "getApiPage(): expected `collection` and `coordinate` in Astro.props. " +
        "Ensure your route uses `getStaticPaths = getApiStaticPaths(<collection>)`.",
    );
  }
  const result = await resolveApiRoute(astro, collection, options);
  if (result instanceof Response) {
    throw new Error(
      `getApiPage(): could not resolve request path "${astro.url.pathname}". ` +
        "Use getApiRoute(Astro) in request-rendered routes to preserve the 404 response.",
    );
  }
  return result;
}

/** Resolve a static or request-rendered API route, preserving redirects and
 * misses as responses that Astro can pass through to custom error pages. */
export function getApiRoute(astro: AstroGlobal, options?: ApiHomeOptions): Promise<ApiRouteProps | Response>;
export function getApiRoute(
  astro: AstroGlobal,
  collection: string,
  options?: ApiHomeOptions,
): Promise<ApiRouteProps | Response>;
export function getApiRoute(
  astro: AstroGlobal,
  collectionOrOptions?: string | ApiHomeOptions,
  maybeOptions?: ApiHomeOptions,
  ...extra: unknown[]
): Promise<ApiRouteProps | Response> {
  rejectExtraArguments("getApiRoute", "(Astro, collection, options)", extra);
  const [collection, options] = apiRouteArguments("getApiRoute", collectionOrOptions, maybeOptions);
  const props = astro.props as {
    collection?: string;
    coordinate?: string;
  };
  if (
    (!props.collection || !props.coordinate) &&
    astro.isPrerendered !== false
  ) {
    throw new Error(
      "getApiRoute(): expected `collection` and `coordinate` in Astro.props. " +
        "Ensure your route uses `getStaticPaths = getApiStaticPaths(<collection>)`.",
    );
  }
  return resolveApiRoute(astro, collection, options).catch((error: unknown) => {
    if (error instanceof Error && error.name === "PageAssetReadOverloadError") {
      return new Response("Temporarily busy", {
        status: 503,
        headers: { "Retry-After": "1" },
      });
    }
    throw error;
  });
}

export {
  API_INDEX_CHUNK_SIZE,
  apiIndexRows,
  chunkApiIndex,
} from "./_internal/api/home-index.js";
export type {
  ApiHome,
  ApiHomePartLink,
  ApiIndexChunk,
  ApiIndexChunkGroup,
  ApiIndexChunkList,
  ApiIndexChunkSection,
  ApiIndexRow,
} from "./_internal/api/home-index.js";

/**
 * The root page of one API version: its servers, sections, and `index` of every
 * endpoint. Readable from any route, not only the API reference's own, so a
 * site can build pages from the whole reference. Pass no `version` for the
 * default. `null` when the collection has no such version.
 *
 *   const root = await getApiRoot(Astro, { collection: "api", version: "v2" });
 */
export async function getApiRoot(
  astro: RouteContext | undefined,
  options: { collection: string; version?: string | null },
): Promise<import("./api/index.js").ApiRootPage | null> {
  const { collection } = options;
  if (!(await loadApiCollections()).includes(collection)) return null;
  const versions = await getApiVersions(collection);
  const version = versions
    ? (versions.find((v) => v.version === options.version) ??
        (options.version == null ? versions.find((v) => v.isDefault) : undefined))?.version
    : options.version == null
      ? null
      : undefined;
  if (version === undefined) return null;
  const { page } = await renderApiEntry(astro, collection, version, collection);
  return page.kind === "api" ? page : null;
}

type CoordinateSource = import("./_internal/api/coordinate-components.js").CoordinateSource;
type CoordinateSources = import("./_internal/api/coordinate-components.js").CoordinateSources;
type CoordinateTarget = import("./_internal/api/coordinate-components.js").CoordinateTarget;
type ApiOperationPage = import("./api/index.js").ApiOperationPage;

const requestCoordinateSources = new WeakMap<Request, CoordinateSources>();

function runtimeCoordinateSources(astro: RouteContext | undefined): CoordinateSources {
  const shared = astro && requestCoordinateSources.get(astro.request);
  if (shared) return shared;
  const sources = new Map<string, Promise<CoordinateSource | undefined>>();
  const read: CoordinateSources = (collection, version) => {
    const key = `${collection}\0${version ?? ""}`;
    let source = sources.get(key);
    if (!source) sources.set(key, (source = coordinateSourceOf(astro, collection, version)));
    return source;
  };
  if (astro) requestCoordinateSources.set(astro.request, read);
  return read;
}

async function coordinateSourceOf(
  astro: RouteContext | undefined,
  collection: string,
  version: string | undefined,
): Promise<CoordinateSource | undefined> {
  if (!(await loadApiCollections()).includes(collection)) {
    const { remoteOperationSource } = await import("./_internal/api/remote-operations-registry.js");
    return remoteOperationSource(version === undefined ? collection : `${collection}@${version}`);
  }
  const versions = await getApiVersions(collection);
  const resolved = versions
    ? (version === undefined ? versions.find((v) => v.isDefault) : versions.find((v) => v.version === version))?.version
    : version === undefined
      ? null
      : undefined;
  if (resolved === undefined) return undefined;
  const entries = new Map<string, Awaited<ReturnType<typeof getVisibleEntries>>[number]>();
  const { hasApiPageAssets, getApiAssetCoordinates } = await import("./_internal/api/page-assets-runtime.js");
  const coordinates = (await hasApiPageAssets(collection))
    ? new Set(await getApiAssetCoordinates(collection, resolved, astro?.request))
    : new Set(
        (await getVisibleEntries([collection], astro ? pageResolutionContext(astro).projection : undefined)).flatMap((entry) => {
          const data = entry.data as { coordinate?: string; version?: string };
          if (data.coordinate === undefined || (data.version ?? null) !== resolved) return [];
          entries.set(data.coordinate, entry);
          return [data.coordinate];
        }),
      );
  const operations = new Map<string, Promise<ApiOperationPage | undefined>>();
  return {
    coordinates,
    operation(coordinate) {
      let operation = operations.get(coordinate);
      if (!operation) {
        operation = readApiPage(astro, collection, resolved, coordinate, entries.get(coordinate)).then((page) =>
          page.kind === "operation" ? page : undefined,
        );
        operations.set(coordinate, operation);
      }
      return operation;
    },
  };
}

export async function getApiCoordinate(astro: RouteContext, coordinate: string): Promise<CoordinateTarget> {
  const { resolveComponentCoordinate } = await import("./_internal/api/coordinate-components.js");
  return resolveComponentCoordinate(coordinate, runtimeCoordinateSources(astro));
}

export async function highlightedResponse(response: import("./_internal/api/coordinate-components.js").ExampleResponse): Promise<string> {
  if (response.highlightedHtml) return response.highlightedHtml;
  const { highlightJson } = await import("./_internal/api/json-highlight.js");
  return highlightJson(response.source);
}

export {
  enumValue,
  exampleResponse,
  exampleSamples,
  fieldHref,
  fieldList,
  fieldRows,
  fieldType,
  omittedNotes,
  operationHref,
  operationOf,
  optionGroups,
  sampleLang,
} from "./_internal/api/coordinate-components.js";
export type { CoordinateTarget, ExampleResponse, FieldOption, FieldRow } from "./_internal/api/coordinate-components.js";

/**
 * The API sidebar, opened at one API page, for any route: a site's own pages
 * can show the same sidebar as its API pages. `href` is the page's nav `href`:
 * the API's mount path and, in query mode, its `?version=`, without the site
 * base. The page and its parents come back expanded, with nothing current and
 * no previous/next links, since the page asking isn't that API page. `version`
 * is the version `href` resolved to, as `getApiRoute` returns it.
 *
 *   const result = await getApiNav(Astro, { collection: "api", href: "/api/d1/" });
 *   if (result) { result.nav; result.version; }
 *
 * `null` when the collection or page doesn't exist, or `href` redirects. It
 * reads only navigation, never the page. It throws on a broken build, and, under
 * `bundle: false`, when the server is at its read limit: an error named
 * `PageAssetReadOverloadError`, which `getApiRoute` answers with a `503`.
 */
export async function getApiNav(
  astro: RouteContext,
  options: { collection: string; href: string },
): Promise<ApiNavResult | null> {
  const { collection, href } = options;
  if (!(await loadApiCollections()).includes(collection)) return null;
  // An href that isn't a URL path names no page.
  let url: URL;
  let path: string;
  try {
    url = new URL(href, "http://nimbus.invalid");
    path = decodeURI(url.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
  // The slug is the path below the API's family path, the same for every
  // version, so `/api/v2/d1/` in path mode is the v2 page `v2/d1`.
  const family = resolveCollectionPrefix(collection, await loadMountContext()).replace(/\/+$/, "");
  if (path !== family && !path.startsWith(`${family}/`)) return null;
  const slug = path.slice(family.length).replace(/^\/+/, "");
  const result = await resolveApiPage(
    {
      props: {},
      params: { slug: slug || undefined },
      url,
      routePattern: "",
      projection: pageResolutionContext(astro).projection,
    },
    { collection },
    apiLookup(astro, (collection, version, coordinate, entry) =>
      readApiNav(astro, collection, version, coordinate, entry),
    ),
  );
  // A home part (`/index/<n>/`) is no nav `href`.
  if (result.status !== "found" || result.page.homePart) return null;
  const { nav, version } = result.page;
  return { nav: await withNavList(openApiNav(nav), collection, version), version };
}

/** What `getApiNav` returns. */
export interface ApiNavResult {
  nav: import("./api/index.js").ApiNav;
  version: string | null;
}

// `(Astro, options)` and `(Astro, collection, options)` both stay valid: the
// collection lets a request-rendered route away from its default URL name it.
function apiRouteArguments(
  helper: string,
  collectionOrOptions: string | ApiHomeOptions | undefined,
  options: ApiHomeOptions | undefined,
): [string | undefined, ApiHomeOptions] {
  if ((options !== undefined && typeof collectionOrOptions !== "string") || typeof options === "string")
    throw new Error(`${helper} takes (Astro, collection, options), with options last.`);
  return typeof collectionOrOptions === "string"
    ? [collectionOrOptions, options ?? {}]
    : [undefined, collectionOrOptions ?? {}];
}

async function resolveApiRoute(
  astro: AstroGlobal,
  routeCollection: string | undefined,
  options: ApiHomeOptions,
): Promise<ApiRouteProps | Response> {
  const result = await resolveApiPage(
    pageResolutionContext(astro),
    { collection: routeCollection },
    apiLookup(astro, (collection, version, coordinate, resolvedEntry) =>
      renderApiEntry(astro, collection, version, coordinate, resolvedEntry),
    ),
  );
  if (result.status !== "found") {
    return proseResolutionResponse(astro, result);
  }
  await assertRouteServesCollection(result.page.collection, astro.routePattern, "getApiStaticPaths");
  const { page, nav, collection, version, coordinate, homePart } = result.page;
  const { apiLists } = await import("virtual:nimbus/config");
  let home: ApiRouteProps["home"];
  if (page.kind === "api") {
    const { apiHome } = await import("./_internal/api/home-index.js");
    const props = astro.props as { coordinate?: string; homeChunkSize?: number };
    const size = options.homeChunkSize;
    if (props.coordinate !== undefined && props.homeChunkSize !== size) {
      throw new Error(
        `nimbus-docs: the API home's homeChunkSize is ${props.homeChunkSize ?? "unset"} in getApiStaticPaths("${collection}") but ${size ?? "unset"} in getApiRoute. Pass API_HOME_CHUNK_SIZE to both, as the api-reference recipe's route does.`,
      );
    }
    home = apiHome(page.index, { homeHref: page.href, part: homePart ?? 1, size, listHref: pageListHref(apiLists, collection, version) }) ?? undefined;
    if (!home && homePart) return proseResolutionResponse(astro, { status: "not-found" });
  }
  return {
    // A later part repeats the home's list; it has no Markdown version.
    page: homePart ? { ...page, markdownHref: undefined } : page,
    nav: await withNavList(nav, collection, version),
    collection,
    version,
    coordinate,
    ...(home ? { home } : {}),
  };
}

// How an API route finds its page: which collections are APIs, query-mode
// version routing, the entry for a store id (from the version's index under
// `bundle: false`), and `read`, which turns the found entry into what the
// caller needs.
function apiLookup<R extends object>(
  astro: RouteContext,
  read: (
    collection: string,
    version: string | null,
    coordinate: string,
    resolvedEntry?: Awaited<ReturnType<typeof getVisibleEntry>>,
  ) => Promise<R>,
) {
  return {
    getApiCollections: loadApiCollections,
    getCollectionAt,
    warn: runtimeWarn,
    async getApiQueryRouting(collection: string) {
      const { apiQueryRouting } = await import("./_internal/api/resolve-versions.js");
      return apiQueryRouting((await loadNimbusConfig()).api, collection);
    },
    async getVisibleEntry(collection: string, id: string, ctx?: ProjectionContext) {
      const { hasApiPageAssets, getApiAssetEntry } =
        await import("./_internal/api/page-assets-runtime.js");
      return (await hasApiPageAssets(collection))
        ? getApiAssetEntry(collection, id, astro.request)
        : getVisibleEntry(collection, id, ctx);
    },
    render: (
      collection: string,
      version: string | null,
      coordinate: string,
      resolvedEntry?: Awaited<ReturnType<typeof getVisibleEntry>>,
    ) => read(collection, version, coordinate, resolvedEntry),
  };
}

// A version's page list file, as the site serves it.
function pageListHref(
  lists: Record<string, Record<string, string>> | undefined,
  collection: string,
  version: string | null,
): string | undefined {
  const file = lists?.[collection]?.[version ?? ""];
  return file ? `/_nimbus/pages/${file}` : undefined;
}

// The version's page list goes on its nav: an on-demand sidebar's filter
// searches it for rows not loaded yet.
type ApiNav = import("./api/index.js").ApiNav;

async function withNavList(nav: ApiNav, collection: string, version: string | null): Promise<ApiNav> {
  const { navLists } = await import("virtual:nimbus/config");
  const listHref = pageListHref(navLists, collection, version);
  return listHref ? { ...nav, listHref } : nav;
}

/** A `bundle: false` page read from its prepared file, tagged for Astro's route cache. */
async function readApiPageFile(
  collection: string,
  version: string | null,
  coordinate: string,
  request: Request,
  cache: { enabled?: boolean; set(entry: unknown): void } | undefined,
  tags: (collection: string, version: string | null) => string[],
) {
  const { getApiAssetPage } = await import("./_internal/api/page-assets-runtime.js");
  const data = await getApiAssetPage(collection, version, coordinate, request);
  if (cache?.enabled) cache.set({ tags: tags(collection, version) });
  return data;
}

// Read one prepared API page and its navigation, from whichever store the
// collection uses: the live collection (`bundle: false`), the prepared content
// entry, or a projection of the configured model (thin entries). Without
// `astro` (a `getStaticPaths` call), the live collection isn't readable.
async function renderApiEntry(
  astro: RouteContext | undefined,
  collection: string,
  version: string | null,
  coordinate: string,
  resolvedEntry?: Awaited<ReturnType<typeof getVisibleEntry>>,
) {
  const { hasApiPageAssets } =
    await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    if (!astro) throw new Error(`nimbus-docs: api "${collection}" sets bundle: false, so its pages are only readable while rendering a request.`);
    // bundle: false reads each page through the site's `apiPages` live
    // collection when src/live.config.ts registers one (a site may wrap the
    // loader), and reads the page file directly otherwise. The request keeps
    // the same-origin fallback for client files served elsewhere.
    const cache = (
      astro as {
        cache?: { enabled?: boolean; set(entry: unknown): void };
      }
    ).cache;
    const [{ API_PAGES_COLLECTION, apiPageCacheTags }, { collections }] = await Promise.all([
      import("./live.js"),
      import("virtual:nimbus/live-collections"),
    ]);
    // The same test Astro's getLiveEntry makes before it calls a loader.
    if (!(API_PAGES_COLLECTION in collections))
      return readApiPageFile(collection, version, coordinate, astro.request, cache, apiPageCacheTags);
    const { getLiveEntry } = await import("astro:content");
    const result = await getLiveEntry(API_PAGES_COLLECTION, {
      collection,
      version,
      id: coordinate,
      request: astro.request,
    });
    if (result.error) throw result.error;
    if (!result.entry)
      throw new Error(`Missing API page ${coordinate} in ${collection}.`);
    // Astro's route cache applies the entry's tags when it's enabled.
    if (cache?.enabled) cache.set(result.entry);
    return result.entry.data as unknown as Awaited<
      ReturnType<
        typeof import("./_internal/api/page-assets-runtime.js").getApiAssetPage
      >
    >;
  }
  const projection = astro ? pageResolutionContext(astro).projection : undefined;
  const read = await readPreparedApiEntry(collection, version, coordinate, projection, resolvedEntry);
  if (read.kind === "projected") {
    return { ...read.projected, page: await withPublishedMarkdownHref(read.projected.page) };
  }
  const { entry, prepared } = read;
  return {
    page: await withPublishedMarkdownHref(prepared.page),
    nav: await preparedEntryNav(entry, prepared.navEntryId, {
      collection,
      version,
      coordinate,
      projection,
      overview: prepared.page.kind === "api",
    }),
  };
}

async function readPreparedApiEntry(
  collection: string,
  version: string | null,
  coordinate: string,
  projection: ProjectionContext | undefined,
  resolvedEntry?: Awaited<ReturnType<typeof getVisibleEntry>>,
) {
  const entry =
    resolvedEntry ??
    (await getVisibleEntries([collection], projection)).find((candidate) => {
      const data = candidate.data as { coordinate?: string; version?: string };
      return data.coordinate === coordinate && (data.version ?? null) === version;
    });
  if (!entry) {
    throw new Error(`Missing prepared API entry for "${coordinate}".`);
  }
  const { isPreparedApiPage } = await import("./_internal/api/prepared.js");
  const prepared = (entry.data as { prepared?: unknown }).prepared;
  if (isPreparedApiPage(prepared)) return { kind: "prepared" as const, entry, prepared };
  if (THIN_API_ENTRIES) {
    return { kind: "projected" as const, projected: await projectConfiguredApiPage(collection, version, coordinate) };
  }
  throw new Error(
    `nimbus-docs: API entry "${entry.id}" is missing prepared page data. Rebuild the content collection.`,
  );
}

async function readApiPage(
  astro: RouteContext | undefined,
  collection: string,
  version: string | null,
  coordinate: string,
  resolvedEntry?: Awaited<ReturnType<typeof getVisibleEntry>>,
) {
  const { hasApiPageAssets, getApiAssetPage } = await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    return astro
      ? (await renderApiEntry(astro, collection, version, coordinate, resolvedEntry)).page
      : (await getApiAssetPage(collection, version, coordinate)).page;
  }
  const projection = astro ? pageResolutionContext(astro).projection : undefined;
  const read = await readPreparedApiEntry(collection, version, coordinate, projection, resolvedEntry);
  return withPublishedMarkdownHref(read.kind === "projected" ? read.projected.page : read.prepared.page);
}

// A prepared entry's navigation: the version's prepared nav (on its nav entry),
// opened at `coordinate` and bounded by the sidebar mode.
async function preparedEntryNav(
  entry: NonNullable<Awaited<ReturnType<typeof getVisibleEntry>>>,
  navEntryId: string,
  options: {
    collection: string;
    version: string | null;
    coordinate: string;
    projection?: ProjectionContext;
    overview: boolean;
  },
): Promise<ApiNav> {
  const { collection, version, coordinate } = options;
  const navEntry =
    entry.id === navEntryId
      ? entry
      : await getVisibleEntry(collection, navEntryId, options.projection);
  const { activatePreparedApiNav, isPreparedApiNav } = await import("./_internal/api/prepared.js");
  const preparedNav = (
    navEntry?.data as { prepared?: { nav?: unknown } } | undefined
  )?.prepared?.nav;
  if (!isPreparedApiNav(preparedNav)) {
    throw new Error(
      `nimbus-docs: API collection "${collection}" is missing prepared navigation for "${coordinate}".`,
    );
  }
  const [
    { applyApiSidebarMode },
    { resolveApiVersion, targetUrlFields },
    config,
  ] = await Promise.all([
    import("./_internal/api/nav-bounds.js"),
    import("./_internal/api/resolve-versions.js"),
    loadNimbusConfig(),
  ]);
  const target = resolveApiVersion(config.api, collection, version, await loadMountContext());
  const nav = activatePreparedApiNav(preparedNav, coordinate);
  return target
    ? applyApiSidebarMode(nav, {
        mode: target.sidebar,
        mountPath: target.mountPath,
        ...targetUrlFields(target),
        overview: options.overview,
      })
    : nav;
}

// One API page's navigation alone, as `renderApiEntry` gives it with the page,
// from whichever store the collection uses. Never reads, projects or copies the
// page: under `bundle: false` it reads only the version's index. The overview is
// the collection's own coordinate.
async function readApiNav(
  astro: RouteContext,
  collection: string,
  version: string | null,
  coordinate: string,
  entry: Awaited<ReturnType<typeof getVisibleEntry>> | undefined,
): Promise<{ nav: ApiNav }> {
  const { hasApiPageAssets, getApiAssetNav } = await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    return getApiAssetNav(collection, version, coordinate, astro.request);
  }
  if (!entry) throw new Error(`Missing prepared API entry for "${coordinate}".`);
  const { preparedNavEntryId } = await import("./_internal/api/prepared.js");
  // Only the envelope is read: the prepared page is left alone.
  const navEntryId = preparedNavEntryId((entry.data as { prepared?: unknown }).prepared);
  const overview = coordinate === collection;
  if (navEntryId === undefined) {
    if (THIN_API_ENTRIES) return { nav: await projectConfiguredApiNav(collection, version, coordinate) };
    throw new Error(
      `nimbus-docs: API entry "${entry.id}" is missing prepared page data. Rebuild the content collection.`,
    );
  }
  const projection = pageResolutionContext(astro).projection;
  return {
    nav: await preparedEntryNav(entry, navEntryId, { collection, version, coordinate, projection, overview }),
  };
}

// The trail to the page stays open, but nothing is current: the page asking
// isn't this API page. Its previous/next links go too.
function openApiNav(nav: ApiNav): ApiNav {
  const open = (item: ApiNav["items"][number]): ApiNav["items"][number] => {
    if (!item.active && !item.expanded) return item;
    const { active: _active, ...rest } = item;
    return { ...rest, expanded: true, children: item.children.map(open) };
  };
  const { prevNext: _prevNext, ...rest } = nav;
  return { ...rest, items: nav.items.map(open) };
}

/**
 * An inline script that keeps a sidebar steady across page loads: it reopens
 * the groups the reader left open (without animating), shows their cached
 * rows, and restores scroll, before the page paints. Render it right after
 * the last sidebar container, unbundled so it runs during parsing:
 *
 *   <script is:inline aria-hidden="true" set:html={navStateScript} />
 *
 * Pair with `initNavSidebar` from `@cloudflare/nimbus-docs/client`, which
 * records the state and loads collapsed groups, and `navBuildId`. See `client/nav-sidebar.ts`
 * for the markup contract.
 */
export const navStateScript = `(function(){var __name=function(f){return f};(${restoreNavState.toString()})(${inlineScriptJson(NAV_STATE_KEYS)});})();`;

/**
 * An inline script that shows each choice group's remembered panel (a URL
 * param, else the reader's saved kind) before the page paints, and keeps the
 * param in the address from page to page. Render it right after the group,
 * unbundled so it runs during parsing:
 *
 *   <script is:inline aria-hidden="true" set:html={choiceStateScript} />
 *
 * See `client/choice.ts` for the markup contract.
 */
export const choiceStateScript = `(function(){var __name=function(f){return f};(${restoreChoice.toString()})(${readUrlParam.toString()},${writeUrlParam.toString()});})();`;

// JSON embedded in an inline <script>: escape what could close the element or
// break the script (`<`, `>`, `/`, and the U+2028/U+2029 line separators).
// `__name` (above) is a no-op stand-in for the helper esbuild's keep-names
// mode (tsx, Vite) inserts into function bodies; the serialized body must not
// depend on it.
function inlineScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003C")
    .replace(/>/g, "\\u003E")
    .replace(/\//g, "\\u002F")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Return the versions of an API family for a picker, or `null` when the
 * collection is unversioned or unknown. Ordered as declared; the default is
 * flagged. Serializable — carries no engine internals.
 */
export async function getApiVersions(
  collection: string,
): Promise<ApiVersionInfo[] | null> {
  const config = await loadNimbusConfig();
  const entry = (config.api ?? []).find((a) => a.collection === collection);
  if (!entry || !entry.versions) return null;
  const { resolveApiFamily } =
    await import("./_internal/api/resolve-versions.js");
  const { pageUrl } = await import("./_internal/api/resolve-versions.js");
  return resolveApiFamily(entry, resolveCollectionPrefix(collection, await loadMountContext())).map((t) => ({
    version: t.version!,
    label: t.label,
    isDefault: t.isDefault,
    status: t.status,
    hidden: t.hidden,
    // Trailing-slashed; a bare `/family/v2` would 307-redirect under
    // directory builds. In query mode this is the version-free landing with
    // the version's query (`/<family>/?version=<id>` for non-defaults).
    url: pageUrl(t, ""),
  }));
}

// ---------------------------------------------------------------------------
// Versioning (data layer)
// ---------------------------------------------------------------------------

/**
 * Return the resolved versioning manifest for the current site, or `null`
 * if the site is unversioned (`nimbus.config.ts` has no `versions` block).
 *
 * Optional fields are normalised to empty arrays (`deprecated`, `hidden`)
 * and `all` is `[current, ...others]` in manifest order — convenient for
 * picker enumeration or anywhere you need every known version slug.
 *
 * Usage:
 *
 *   const versions = await getVersions();
 *   if (versions) {
 *     for (const slug of versions.all) {
 *       // …enumerate
 *     }
 *   }
 *
 * Reads from `virtual:nimbus/config`, so the cost is one cached dynamic
 * import per build.
 */
export async function getVersions(): Promise<ResolvedVersions | null> {
  const config = await loadNimbusConfig();
  const v = config.versions;
  if (!v) return null;
  const others = v.others ?? [];
  return {
    current: v.current,
    others,
    deprecated: v.deprecated ?? [],
    hidden: v.hidden ?? [],
    all: [v.current, ...others],
  };
}

/**
 * Return the version slug a given Astro content collection ID belongs to,
 * or `null` if the collection is not a version of the primary docs.
 *
 * Rules:
 *   - `"docs"` → `versions.current` (the current version's label).
 *   - `"docs-<slug>"` where `<slug>` appears in `versions.current` or
 *     `versions.others` → `<slug>`.
 *   - Anything else (e.g. `"blog"`, `"api"`, `"docs-archive"` when
 *     `archive` isn't in the manifest) → `null`.
 *
 * Returns `null` whenever the site has no `versions` config at all,
 * regardless of collection ID.
 *
 * Usage in a route:
 *
 *   const { entry } = Astro.props;
 *   const version = await getCurrentVersion(entry.collection);
 *   // version === "v3" for entries in `docs`, "v2" for entries in `docs-v2`, …
 */
export async function getCurrentVersion(
  collectionId: string,
): Promise<string | null> {
  const versions = await getVersions();
  if (!versions) return null;
  if (collectionId === PRIMARY_COLLECTION) return versions.current;
  if (!collectionId.startsWith("docs-")) return null;
  const suffix = collectionId.slice("docs-".length);
  return versions.all.includes(suffix) ? suffix : null;
}

/**
 * Look up the cross-version alternates for a given Astro entry. For picker
 * links, prefer {@link getVersionSwitchUrl}.
 *
 * Returns `null` when the entry is not part of a versioning manifest
 * (unversioned site, non-`docs` collection like `blog`/`api`, or the
 * lookup misses for any other reason). Otherwise returns a record with:
 *
 *   - `self`: the entry being looked up, expressed as a `VersionPageRef`.
 *   - `alternates`: every other version's sibling page for the same
 *     logical content (same slug or linked via `previousSlug`). Sorted
 *     in manifest version order.
 *   - `canonical`: the current-version sibling when one exists and
 *     isn't `self`. `null` when `self` is already the current version
 *     or no current-version sibling exists.
 *
 * Routes inject `<link rel="alternate">` for every entry in
 * `alternates`, and `<link rel="canonical">` pointing at `canonical.url`
 * when canonical is non-null.
 *
 * Usage in a route:
 *
 *   const { entry } = Astro.props;
 *   const alts = await getVersionAlternates(entry.collection, entry.id);
 *
 *   {alts?.alternates.map((a) => (
 *     <link rel="alternate" data-version={a.version} href={a.url} />
 *   ))}
 *   {alts?.canonical && <link rel="canonical" href={alts.canonical.url} />}
 */
export async function getVersionAlternates(
  collectionId: string,
  entryId: string,
): Promise<VersionAlternateRecord | null> {
  const table = await loadVersionAlternates();
  const key = `${collectionId}:${entryId}`;
  return table[key] ?? null;
}

/**
 * API-family variant of {@link getVersionAlternates}. API alternates are keyed
 * by `family@version:coordinate`, which the `(collection, entryId)` accessor
 * cannot address. Pass the `version` and `coordinate` from
 * {@link getApiStaticPaths}. Returns `null` for an unversioned family. An API
 * with `bundle: false` doesn't keep this table and throws; use
 * {@link getVersionSwitchUrl} and {@link getApiVersionHead} there.
 */
export async function getApiVersionAlternates(
  collection: string,
  version: string | null,
  coordinate: string,
): Promise<VersionAlternateRecord | null> {
  const { hasApiPageAssets } =
    await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    throw new Error(
      `NIMBUS_API_EAGER_ALTERNATES: getApiVersionAlternates doesn't work for "${collection}", which sets bundle: false. Use getVersionSwitchUrl for picker links and getApiVersionHead for heads; see upgrade entry api-request-path.`,
    );
  }
  if (version == null) return null;
  const config = await loadNimbusConfig();
  const { resolveApiVersion } =
    await import("./_internal/api/resolve-versions.js");
  const target = resolveApiVersion(config.api, collection, version, await loadMountContext());
  if (!target) return null;
  const table = await loadVersionAlternates();
  return table[`${target.versionKey}:${coordinate}`] ?? null;
}

export interface VersionSwitchOptions {
  collection: string;
  sourceVersion: string;
  id: string;
  targetVersion: string;
}

/** One picker API for both rendering modes. URLs exclude Astro's base; apply withBase at the component boundary. */
export async function getVersionSwitchUrl(
  options: VersionSwitchOptions,
): Promise<string> {
  const { collection, sourceVersion, id, targetVersion } = options;
  const { hasApiPageAssets } =
    await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    // Loading the config installs the link policy toDocumentHref reads.
    await loadNimbusConfig();
    const params = new URLSearchParams({
      collection,
      sourceVersion,
      id,
      targetVersion,
    });
    // An injected endpoint follows the site's trailingSlash policy.
    return `${toDocumentHref("/_nimbus/version-switch")}?${params}`;
  }
  const config = await loadNimbusConfig();
  if (config.api?.some((entry) => entry.collection === collection)) {
    const { apiPageSlug, resolveApiVersion, pageUrl } =
      await import("./_internal/api/resolve-versions.js");
    const mountContext = await loadMountContext();
    const target = resolveApiVersion(config.api, collection, targetVersion, mountContext);
    if (!target)
      throw new Error(
        `Unknown target version ${targetVersion} for ${collection}.`,
      );
    if (!resolveApiVersion(config.api, collection, sourceVersion, mountContext))
      throw new Error(
        `Unknown source version ${sourceVersion} for ${collection}.`,
      );
    const record = await getApiVersionAlternates(collection, sourceVersion, id);
    if (!record) {
      // No alternates record: a single-version family, or a page added since
      // the dev server built the table. Stay on the page when it exists in
      // the target version; otherwise land on that version, as pickers did.
      if (sourceVersion === targetVersion) {
        const entry = (await getVisibleEntries([collection])).find(
          (candidate) => {
            const data = candidate.data as {
              coordinate?: string;
              version?: string;
            };
            return data.coordinate === id && data.version === sourceVersion;
          },
        );
        // A non-default store id carries its version, which pageUrl adds back.
        if (entry) return pageUrl(target, apiPageSlug(target, entry.id));
      }
      return pageUrl(target, "");
    }
    const sibling =
      record?.self.version === targetVersion
        ? record.self
        : record?.alternates.find((entry) => entry.version === targetVersion);
    return sibling?.url ?? pageUrl(target, "");
  }
  const versions = await getVersions();
  if (!versions?.all.includes(targetVersion))
    throw new Error(`Unknown target version ${targetVersion}.`);
  const record = await getVersionAlternates(collection, id);
  const sibling =
    record?.self.version === targetVersion
      ? record.self
      : record?.alternates.find((entry) => entry.version === targetVersion);
  return (
    sibling?.url ??
    (targetVersion === versions.current
      ? "/"
      : ((await getVersionLandingUrl(targetVersion)) ?? `/${targetVersion}/`))
  );
}

/** Internal endpoint dispatch; never enumerate the retained versions' page indexes. */
export async function resolveVersionSwitch(
  options: VersionSwitchOptions,
  request?: Request,
): Promise<string | null> {
  const { hasApiPageAssets, resolveApiAssetSwitch } =
    await import("./_internal/api/page-assets-runtime.js");
  if (!(await hasApiPageAssets(options.collection))) return null;
  return resolveApiAssetSwitch(
    options.collection,
    options.sourceVersion,
    options.id,
    options.targetVersion,
    request,
  );
}

/** Head metadata; for an API with `bundle: false` it reads only the selected version's index. */
export async function getApiVersionHead(
  collection: string,
  version: string,
  coordinate: string,
  request?: Request,
): Promise<{
  canonical: { url: string } | null;
  alternates: VersionAlternateRecord["alternates"];
  bundled: boolean;
}> {
  const { hasApiPageAssets, getApiAssetCanonical } =
    await import("./_internal/api/page-assets-runtime.js");
  if (await hasApiPageAssets(collection)) {
    const url = await getApiAssetCanonical(
      collection,
      version,
      coordinate,
      request,
    );
    return { canonical: url ? { url } : null, alternates: [], bundled: false };
  }
  const record = await getApiVersionAlternates(collection, version, coordinate);
  return {
    canonical: record?.canonical ?? null,
    alternates: record?.alternates ?? [],
    bundled: true,
  };
}

/**
 * Convenience wrapper: returns just the canonical URL for an entry, or
 * `null` when none applies. Equivalent to
 * `(await getVersionAlternates(c, e))?.canonical?.url ?? null` — handy
 * when a route only needs the canonical and not the full alternates list.
 */
export async function getCanonicalUrl(
  collectionId: string,
  entryId: string,
): Promise<string | null> {
  const record = await getVersionAlternates(collectionId, entryId);
  return record?.canonical?.url ?? null;
}

/**
 * The `llms.txt` index a route of the site serves for a page: the page's
 * collection index when a route serves it, else the site's `/llms.txt`, else
 * `null`. Agent surfaces follow the route files, so a layout that names the
 * index reads this rather than {@link getCollectionLlmsUrl}, which only says
 * where the index would be.
 */
export async function getPublishedLlmsUrl(
  collectionId: import("astro:content").CollectionKey | (string & {}) = PRIMARY_COLLECTION,
): Promise<string | null> {
  const publishes = await publishedAgentUrls();
  const own = await getCollectionLlmsUrl(collectionId);
  if (publishes(own)) return own;
  return publishes("/llms.txt") ? "/llms.txt" : null;
}

/**
 * Return the agent index URL path (the `/llms.txt` route) that
 * corresponds to a given Astro collection. The path is mount-point
 * aware: pages in version collections point at the per-version index,
 * pages in non-primary collections point at their per-collection index,
 * and the primary `docs` collection points at the root.
 *
 *   - `"docs"`        → `"/llms.txt"`
 *   - `"docs-v1"`     → `"/v1/llms.txt"`     (when `v1` is in `versions.others`)
 *   - `"blog"`        → `"/blog/llms.txt"`
 *   - `"api"`         → `"/api/llms.txt"`
 *   - `"docs-archive"` (unrecognised version slug) → `"/docs-archive/llms.txt"`
 *
 * Returns a path with a leading slash and no trailing slash. Routes
 * resolve it against `Astro.site` to produce a full URL. The path is where
 * the index would be; {@link getPublishedLlmsUrl} says whether a route of the
 * site serves it.
 *
 * Used by `BaseLayout` and `AgentDirective` to surface the correct
 * agent index hint on every page — readers landing on `/v1/foo` get
 * pointed at `/v1/llms.txt`, not `/llms.txt`, so agents don't crawl
 * the wrong section.
 */
export async function getCollectionLlmsUrl(
  collectionId: import("astro:content").CollectionKey | (string & {}),
): Promise<string> {
  if (collectionId === PRIMARY_COLLECTION) return "/llms.txt";
  const versions = await getVersions();
  if (versions && collectionId.startsWith("docs-")) {
    const slug = collectionId.slice("docs-".length);
    if (versions.others.includes(slug)) {
      // Hidden versions do NOT emit a per-section /<v>/llms.txt — the
      // [section] route filters them out. Pointing readers at a 404
      // breaks the agent-discovery contract. Fall back to the root
      // index for hidden version pages instead.
      if (versions.hidden.includes(slug)) return "/llms.txt";
      return `/${slug}/llms.txt`;
    }
  }
  const prefix = resolveCollectionPrefix(collectionId, await loadMountContext());
  // A `[section]` route serves one-segment sections only; the root index
  // lists a nested collection's pages instead.
  if (prefix.lastIndexOf("/") > 0 && !(await loadNestedLlmsSections())) return "/llms.txt";
  return `${prefix}/llms.txt`;
}

/**
 * Where a collection is served, as a link without `base`, like the other URL
 * helpers: `"/products/sdk"` for a collection whose route file is
 * `src/pages/products/sdk/[...slug].astro`, `"/"` for one at the root. Follows
 * `trailingSlash`. Apply `withBase` before rendering it.
 *
 * ```astro
 * const sdkHref = withBase(await getCollectionUrl("sdk"), import.meta.env.BASE_URL);
 * ```
 *
 * Throws for a name that isn't a page collection, so a typo fails the build
 * rather than linking nowhere.
 */
export async function getCollectionUrl(
  collection: import("astro:content").CollectionKey | (string & {}),
): Promise<string> {
  await loadNimbusConfig();
  const pageCollections = await loadIndexedCollections();
  if (!pageCollections.includes(collection))
    throw new Error(
      `nimbus-docs: getCollectionUrl("${collection}"): no page collection is named "${collection}". ` +
        `Page collections: ${pageCollections.join(", ") || "none"}.`,
    );
  return toDocumentHref(resolveCollectionPrefix(collection, await loadMountContext()) || "/");
}

/**
 * Look up the versioning status for a page's collection — what the
 * layout needs to decide whether to render the deprecation banner,
 * apply the Pagefind facet filters, or exclude the page from search
 * entirely.
 *
 * Returns `null` when the site is unversioned or the page is not part
 * of a version collection (regular `docs`, `blog`, `api`, …). Layouts
 * treat that as "no versioning UI to apply" — render normally.
 *
 * Usage:
 *
 *   const status = await getVersionStatus(entry.collection);
 *   if (status?.isDeprecated) {
 *     // render the deprecation banner
 *   }
 */
/**
 * Resolve a URL that's guaranteed to exist within a given version's
 * collection. Used by the picker (and any other "jump to that version"
 * surface) to avoid landing readers on a 404 when the current page has
 * no same-logical-page sibling in the target version.
 *
 * Resolution order:
 *   1. If `docs-<v>/index` exists, return its URL (the conventional
 *      "version landing page").
 *   2. If `docs-<v>/overview` exists, return its URL (common alternate
 *      name for a landing page).
 *   3. Otherwise return the first indexed entry's URL in that version,
 *      sorted by URL — matches `getIndexedTopLevel()`'s sort so the
 *      choice is deterministic across builds.
 *   4. If the version has no indexed entries at all, return `null`.
 *      Callers should treat that as "this version has nothing to link
 *      to" and either omit the picker entry or fall back to the
 *      version's URL prefix root (which may still 404, but that's the
 *      authoring problem to fix, not the picker's).
 *
 * `version` is the manifest slug (e.g. `"v0"`), NOT the collection ID
 * (`"docs-v0"`). For the current version, returns `"/"` when at least
 * one current-version entry exists, else `null`.
 *
 * Reads from `getIndexedEntries()`, so the cost is one cached lookup
 * per build (the indexed list is computed once per page render).
 */
export async function getVersionLandingUrl(
  version: string,
): Promise<string | null> {
  const versions = await getVersions();
  if (!versions) return null;
  if (!versions.all.includes(version)) return null;

  const targetCollection =
    version === versions.current ? PRIMARY_COLLECTION : `docs-${version}`;
  const items = await getIndexedEntries();
  const inVersion = items.filter((i) => i.collection === targetCollection);
  if (inVersion.length === 0) return null;

  const byId = new Map(inVersion.map((i) => [i.entry.id, i]));
  // Prefer index / overview by convention.
  const preferred = byId.get("index") ?? byId.get("overview");
  // `IndexedEntry.url` is already the trailing-slash browser-href form
  // the version picker renders, so no extra normalization here.
  if (preferred) return preferred.url;
  // Else first by URL (sort is alphabetical → deterministic).
  inVersion.sort((a, b) => a.url.localeCompare(b.url));
  return inVersion[0]!.url;
}

export { getPageLanguage, type PageLanguage } from "./_internal/page-language.js";

export async function getVersionStatus(
  collectionId: string,
): Promise<VersionStatus | null> {
  // API version key (`family@version`): version ids and family names never
  // contain `@`, so a single `@` unambiguously marks the API axis. Resolve its
  // status from the family so the head can `noindex` hidden versions and
  // layouts can render the deprecated banner.
  const at = collectionId.indexOf("@");
  if (at > 0) {
    const family = collectionId.slice(0, at);
    const version = collectionId.slice(at + 1);
    const apiVersions = await getApiVersions(family);
    if (apiVersions) {
      const match = apiVersions.find((v) => v.version === version);
      if (!match) return null;
      return {
        version,
        isCurrent: match.isDefault,
        isDeprecated: match.status === "deprecated",
        isHidden: match.hidden,
      };
    }
  }

  const versions = await getVersions();
  if (!versions) return null;
  const version = await getCurrentVersion(collectionId);
  if (version === null) return null;
  return {
    version,
    isCurrent: version === versions.current,
    isDeprecated: versions.deprecated.includes(version),
    isHidden: versions.hidden.includes(version),
  };
}

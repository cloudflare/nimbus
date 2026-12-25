import type { ApiNav, ApiNavItem, ApiPageProps } from "./api-view-types.js";
import { apiPrevNext } from "./nav-bounds.js";

export const preparedApiVersion = 2;

export interface PreparedApiNav {
  version: typeof preparedApiVersion;
  nav: ApiNav;
  paths: Record<string, string[]>;
}

export interface PreparedApiPage {
  version: typeof preparedApiVersion;
  page: ApiPageProps;
  navEntryId: string;
  nav?: PreparedApiNav;
}

export function prepareApiNav(nav: ApiNav): PreparedApiNav {
  const paths: Record<string, string[]> = Object.create(null);
  const visit = (item: ApiNavItem, parentPath: string[]) => {
    const path = [...parentPath, item.coordinate];
    paths[item.coordinate] = path;
    for (const child of item.children) visit(child, path);
  };
  for (const item of nav.items) visit(item, []);
  return { version: preparedApiVersion, nav, paths };
}

export function activatePreparedApiNav(
  prepared: PreparedApiNav,
  coordinate: string,
): ApiNav {
  const path = prepared.paths[coordinate];
  if (!path) return prepared.nav;
  const prevNext = apiPrevNext(prepared.nav.items, coordinate);
  const onPath = new Set(path);
  const overlay = (item: ApiNavItem): ApiNavItem => {
    if (!onPath.has(item.coordinate)) return item;
    const next = { ...item, children: item.children.map(overlay) };
    if (item.coordinate === coordinate) next.active = true;
    else next.expanded = true;
    return next;
  };
  return { ...prepared.nav, items: prepared.nav.items.map(overlay), ...(prevNext && { prevNext }) };
}

/**
 * The entry holding a prepared page's navigation, read from the envelope alone:
 * the page itself is never touched. `undefined` when `value` isn't a prepared
 * page of this version (a thin entry).
 */
export function preparedNavEntryId(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const prepared = value as { version?: unknown; navEntryId?: unknown };
  return prepared.version === preparedApiVersion && typeof prepared.navEntryId === "string"
    ? prepared.navEntryId
    : undefined;
}

export function isPreparedApiPage(value: unknown): value is PreparedApiPage {
  if (!value || typeof value !== "object") return false;
  const prepared = value as Partial<PreparedApiPage>;
  if (
    prepared.version === preparedApiVersion &&
    typeof prepared.navEntryId === "string" &&
    !!prepared.page &&
    typeof prepared.page === "object"
  ) {
    const page = prepared.page as ApiPageProps;
    if (page.kind !== "operation") return true;
    if (
      page.example !== undefined &&
      (!page.example ||
        typeof page.example !== "object" ||
        typeof page.example.highlightedHtml !== "string" ||
        page.example.highlightedHtml.length === 0)
    ) {
      return false;
    }
    if (!preparedSamples(page.samples)) return false;
    if (
      !Array.isArray(page.responses) ||
      page.responses.some(
        (response) =>
          !response ||
          typeof response !== "object" ||
          (response.example !== undefined &&
            (!response.example ||
              typeof response.example !== "object" ||
              typeof response.example.highlightedHtml !== "string" ||
              response.example.highlightedHtml.length === 0)) ||
          (response.additionalMedia !== undefined &&
            !preparedMediaList(response.additionalMedia)),
      )
    ) {
      return false;
    }
    if (
      page.requestExamples !== undefined &&
      (!Array.isArray(page.requestExamples) ||
        page.requestExamples.some(
          (example) =>
            !example ||
            typeof example !== "object" ||
            typeof example.highlightedHtml !== "string" ||
            example.highlightedHtml.length === 0 ||
            (example.samples !== undefined && !preparedSamples(example.samples)),
        ))
    ) {
      return false;
    }
    if (page.additionalBodies === undefined) return true;
    return preparedMediaList(page.additionalBodies);
  }
  return false;
}

function preparedSamples(samples: unknown): boolean {
  return (
    Array.isArray(samples) &&
    samples.every(
      (sample) =>
        sample &&
        typeof sample === "object" &&
        typeof sample.highlightedHtml === "string" &&
        sample.highlightedHtml.length > 0,
    )
  );
}

/** A list of additional media bodies (request or response) whose examples, if
 *  any, were highlighted during content sync. */
function preparedMediaList(list: unknown): boolean {
  return (
    Array.isArray(list) &&
    !list.some(
      (body: { example?: { highlightedHtml?: unknown } } | null) =>
        !body ||
        typeof body !== "object" ||
        (body.example !== undefined &&
          (!body.example ||
            typeof body.example !== "object" ||
            typeof body.example.highlightedHtml !== "string" ||
            body.example.highlightedHtml.length === 0)),
    )
  );
}

export function isPreparedApiNav(value: unknown): value is PreparedApiNav {
  if (!value || typeof value !== "object") return false;
  const prepared = value as Partial<PreparedApiNav>;
  return (
    prepared.version === preparedApiVersion &&
    !!prepared.nav &&
    typeof prepared.nav === "object" &&
    !!prepared.paths &&
    typeof prepared.paths === "object"
  );
}

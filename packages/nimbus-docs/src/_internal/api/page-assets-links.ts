import type { ParsedPageAssetIndex } from "../page-assets.js";
import { pageUrl, type ResolvedApiVersion } from "./resolve-versions.js";

const prefix = "nimbus-ref:v1:";
function coordinate(token: string): { id: string; fragment: string } {
  const match = /^nimbus-ref:v1:([A-Za-z0-9_-]+)(?:#(.*))?$/.exec(token);
  if (!match) throw new Error("Malformed generated page link token.");
  const bytes = Uint8Array.from(
    atob(match[1]!.replace(/-/g, "+").replace(/_/g, "/")),
    (char) => char.charCodeAt(0),
  );
  const id = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!id) throw new Error("Empty generated page link identity.");
  const fragment =
    match[2] === undefined
      ? ""
      : `#${encodeURIComponent(decodeURIComponent(match[2]))}`;
  return { id, fragment };
}

/** Where a record's links point: a page's URL, and its Markdown URL when one is served. */
export interface PageLinkUrls {
  page(slug: string): string;
  markdown(slug: string): string | undefined;
}

/** Copy before contextualizing: cached records belong to every version/request. */
export function resolveApiAssetLinks(
  value: unknown,
  target: ResolvedApiVersion,
  index: Pick<ParsedPageAssetIndex, "byId">,
  /** Whether a route of the site serves a page's `.md` URL. Every URL by default. */
  publishesMarkdown: (href: string) => boolean = () => true,
): unknown {
  return resolvePageLinks(value, index, {
    page: (slug) => pageUrl(target, slug),
    markdown: (slug) => {
      const href = `${target.mountPath}${slug ? `/${slug}` : ""}/index.md`;
      return target.isDefault && publishesMarkdown(href) ? href : undefined;
    },
  });
}

export function resolvePageLinks(
  value: unknown,
  index: Pick<ParsedPageAssetIndex, "byId">,
  urls: PageLinkUrls,
): unknown {
  if (typeof value === "string") {
    if (!value.startsWith("nimbus-ref:")) return value;
    if (!value.startsWith(prefix))
      throw new Error("Unsupported generated page link token revision.");
    const ref = coordinate(value);
    const row = index.byId.get(ref.id);
    if (!row)
      throw new Error(`Generated link points to missing page ${ref.id}.`);
    return urls.page(row.slug) + ref.fragment;
  }
  if (Array.isArray(value))
    return value.map((item) => resolvePageLinks(item, index, urls));
  if (!value || typeof value !== "object") return value;
  const out = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      resolvePageLinks(item, index, urls),
    ]),
  );
  if (out.apiSchemaVersion === 1 && typeof out.coordinate === "string") {
    const row = index.byId.get(out.coordinate);
    if (!row) throw new Error("Prepared page is absent from its index.");
    const href = urls.markdown(row.slug);
    if (href) out.markdownHref = href;
    else delete out.markdownHref;
  }
  return out;
}

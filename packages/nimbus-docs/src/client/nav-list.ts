/**
 * nav-list.ts — the page list behind an on-demand API sidebar's filter
 * (`ApiNav.listHref`). Each list is fetched at most once per page load and
 * matched locally.
 */

export interface NavListRow {
  title: string;
  method?: string;
  path?: string;
  /** The row's ancestors in the sidebar, joined with " › ", to tell apart
   *  pages that share a title. */
  group?: string;
  /** Root-relative, without the site base. */
  url: string;
}

const lists = new Map<string, Promise<NavListRow[]>>();

/** Start or reuse the one fetch of a list. A failed fetch is retried next time. */
export function loadNavList(url: string): Promise<NavListRow[]> {
  let list = lists.get(url);
  if (!list) {
    list = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      return response.json() as Promise<NavListRow[]>;
    });
    list.catch(() => lists.delete(url));
    lists.set(url, list);
  }
  return list;
}

/**
 * Rows whose method, path and title together contain every word of `query`,
 * best first: an exact title, then a title starting with the query, then
 * titles holding every word, then rows where some words match only the
 * method or path. Title matches tie toward the
 * shorter title; everything else keeps list order.
 */
export function matchNavList(rows: NavListRow[], query: string): NavListRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const phrase = words.join(" ");
  const scored: { row: NavListRow; rank: number; index: number }[] = [];
  rows.forEach((row, index) => {
    const title = row.title.toLowerCase();
    const text = `${row.method ?? ""} ${row.path ?? ""} ${title}`.toLowerCase(); // method and path keep their case until here
    if (!words.every((word) => text.includes(word))) return;
    const rank =
      title === phrase
        ? 0
        : title.startsWith(phrase)
          ? 1
          : words.every((word) => title.includes(word))
            ? 2
            : 3;
    scored.push({ row, rank, index });
  });
  return scored
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        // A match that needs the method or path says little about its title, so its length doesn't count.
        (a.rank < 3 ? a.row.title.length - b.row.title.length : 0) ||
        a.index - b.index,
    )
    .map(({ row }) => row);
}

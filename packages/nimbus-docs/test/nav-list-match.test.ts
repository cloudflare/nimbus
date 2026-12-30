import assert from "node:assert/strict";
import { test } from "node:test";
import { matchNavList, type NavListRow } from "../src/client/nav-list.js";
import { apiNavList } from "../src/_internal/api/nav-list.js";
import type { ApiNav, ApiNavItem } from "../src/_internal/api/api-view-types.js";

const row = (title: string, path: string): NavListRow => ({
  title,
  method: "GET",
  path,
  url: `/${title.toLowerCase().replace(/\s+/g, "-")}/`,
});

// Sidebar order, where the exact match sits behind longer titles that only
// match through the path.
const rows = [
  row("List Custom Origin Trust Store Details", "/zones/{zone_id}/acm/custom_trust_store"),
  row("List Regional Hostnames", "/zones/{zone_id}/addressing/regional_hostnames"),
  row("Zone Details", "/zones/{zone_id}"),
  row("List Zones Holds", "/zones/{zone_id}/hold"),
  row("List Zones", "/zones"),
  row("Get account", "/accounts/{account_id}"),
];

test("matchNavList puts the exact title first, then title matches, then path-only matches", () => {
  assert.deepEqual(
    matchNavList(rows, "List Zones").map((r) => r.title),
    [
      "List Zones",
      "List Zones Holds",
      "List Custom Origin Trust Store Details",
      "List Regional Hostnames",
    ],
  );
});

test("matchNavList ranks all words in the title above path-only matches", () => {
  assert.deepEqual(
    matchNavList(rows, "zones list").map((r) => r.title),
    [
      "List Zones",
      "List Zones Holds",
      "List Custom Origin Trust Store Details",
      "List Regional Hostnames",
    ],
  );
});

test("matchNavList ranks a title starting with the query above a shorter one holding its words", () => {
  assert.deepEqual(
    matchNavList([row("Zones List", "/a"), row("List Zones Holds", "/b")], "list zones").map((r) => r.title),
    ["List Zones Holds", "Zones List"],
  );
});

test("matchNavList keeps list order between equal matches", () => {
  const twins = [row("List tags", "/a/tags"), row("List tags", "/b/tags")];
  assert.deepEqual(
    matchNavList(twins, "tags").map((r) => r.path),
    ["/a/tags", "/b/tags"],
  );
});

test("matchNavList still requires every word and returns nothing for a blank query", () => {
  assert.deepEqual(matchNavList(rows, "zones account"), []);
  assert.deepEqual(matchNavList(rows, "   "), []);
});

test("apiNavList labels each row with its sidebar ancestors", () => {
  const item = (label: string, children: ApiNavItem[] = [], href?: string): ApiNavItem => ({
    coordinate: label,
    label,
    kind: href?.includes("/methods/") ? "operation" : "section",
    ...(href ? { href, method: "GET" } : {}),
    children,
  });
  const nav = {
    items: [
      item("Zones", [item("List Zones", [], "/zones/methods/list/")], "/zones/"),
      item("Zero Trust", [item("Access", [item("Tags", [item("List tags", [], "/zero-trust/access/tags/methods/list/")])])]),
    ],
  } as ApiNav;
  const rows = JSON.parse(apiNavList(nav, {}).body) as NavListRow[];
  assert.deepEqual(
    rows.map((r) => [r.title, r.ancestors]),
    [
      ["Zones", undefined],
      ["List Zones", ["Zones"]],
      ["List tags", ["Zero Trust", "Access", "Tags"]],
    ],
  );
});

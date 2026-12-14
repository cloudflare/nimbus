import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiOperationPage, JsonValue } from "../src/_internal/api/api-view-types.js";
import { apiExampleMarkdown, exampleResponse, fieldRows } from "../src/_internal/api/coordinate-components.js";

const forecast: JsonValue = {
  location: { name: "Oslo", country: "NO" },
  units: "metric",
  days: [
    { date: "2026-01-14", condition: { text: "Light snow" } },
    { date: "2026-01-15", wind: { speed: 4 } },
  ],
};

function operation(value: JsonValue, mediaType = "application/json"): ApiOperationPage {
  return {
    title: "Get a daily forecast",
    responses: [{ status: "200", statusClass: "success", example: { mediaType, value } }],
  } as unknown as ApiOperationPage;
}

test("a response shows only the paths a guide names", () => {
  const response = exampleResponse(operation(forecast), ["location.name", "days.date"]);
  assert.deepEqual(JSON.parse(response!.source), {
    location: { name: "Oslo" },
    days: [{ date: "2026-01-14" }, { date: "2026-01-15" }],
  });
});

test("a path only some array items have is known", () => {
  const response = exampleResponse(operation(forecast), ["days.wind.speed"]);
  assert.deepEqual(JSON.parse(response!.source), { days: [{}, { wind: { speed: 4 } }] });
});

test("a path the example lacks fails, naming the nearest one", () => {
  assert.throws(
    () => exampleResponse(operation(forecast), ["units", "location.nam"]),
    /Get a daily forecast's 200 example has no "location\.nam"\. Did you mean "location\.name"\?/,
  );
});

test("a path with nothing near it fails, listing what the example has", () => {
  assert.throws(
    () => exampleResponse(operation(forecast), ["humidity_percent"]),
    /has no "humidity_percent"\. It has: location, location\.name, location\.country, units, days, days\.date, /,
  );
});

test("a long example lists only its first paths", () => {
  const wide = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`metric_number_${i}`, i]));
  assert.throws(() => exampleResponse(operation(wide), ["humidity_percent"]), /metric_number_11, and more\.$/);
});

test("a path fails when the operation has no response example", () => {
  const bare = { title: "Delete a subscription", responses: [{ status: "204" }] } as unknown as ApiOperationPage;
  assert.throws(() => exampleResponse(bare, ["id"]), /Delete a subscription has no response example to pick fields from\./);
  assert.equal(exampleResponse(bare, undefined), undefined);
  assert.equal(exampleResponse(bare, false), undefined);
});

test("a path fails on an example that is not an object", () => {
  assert.throws(() => exampleResponse(operation("ok"), ["status"]), /has no "status"\.$/);
  assert.throws(() => exampleResponse(operation("id,name", "text/csv"), ["id"]), /is text\/csv, so it has no fields to pick/);
});

test("a key that holds a dot is picked whole", () => {
  const response = exampleResponse(operation({ "rate.limit": 60, rate: { limit: 5 } }), ["rate.limit"]);
  assert.deepEqual(JSON.parse(response!.source), { "rate.limit": 60, rate: { limit: 5 } });
});

test("a path keeps nothing from a value it does not reach into", () => {
  for (const rate of ["unrelated", null, 7] as JsonValue[]) {
    const response = exampleResponse(operation({ "rate.limit": 60, rate }), ["rate.limit"]);
    assert.deepEqual(JSON.parse(response!.source), { "rate.limit": 60 });
  }
});

test("a parent and its child, or the same path twice, keep the parent whole", () => {
  const response = exampleResponse(operation(forecast), ["location", "location.name", "units", "units"]);
  assert.deepEqual(JSON.parse(response!.source), { location: { name: "Oslo", country: "NO" }, units: "metric" });
});

test("a key named like an object's prototype is kept", () => {
  const response = exampleResponse(operation(JSON.parse('{"__proto__":60,"id":"a"}')), ["__proto__"]);
  assert.equal(response!.source, '{\n  "__proto__": 60\n}');
});

test("a deprecated operation says so in an example's Markdown", () => {
  const ping = { ...operation({ ok: true }), coordinate: "ping", method: "get", path: "/ping", href: "/api/ping/", samples: [] };
  const line = (deprecated: boolean) =>
    apiExampleMarkdown({ operation: { ...ping, deprecated } as ApiOperationPage, coordinate: "ping" }, {}, "/").split("\n")[0];
  assert.equal(line(true), "[Get a daily forecast](/api/ping/) `GET /ping` (deprecated)");
  assert.equal(line(false), "[Get a daily forecast](/api/ping/) `GET /ping`");
});

test("an unknown field fails, naming the nearest one or what the list has", () => {
  const field = (name: string) => ({ name, coordinate: `op.query.${name}`, type: "string", children: [], childCount: 0 });
  const list = { coordinate: "op.query", fields: [field("latitude"), field("longitude")] } as unknown as Parameters<typeof fieldRows>[0];
  assert.deepEqual(fieldRows(list, ["longitude"]).map((row) => row.path), ["longitude"]);
  assert.throws(() => fieldRows(list, ["latitud"]), /op\.query has no field "latitud"\. Did you mean "latitude"\?/);
  assert.throws(() => fieldRows(list, ["days"]), /op\.query has no field "days"\. It has: latitude, longitude\.$/);
  assert.throws(
    () => fieldRows({ ...list, total: 1200 }, ["days"]),
    /has no field "days"\. The reference lists 2 of its 1200 fields\. It has: latitude, longitude\.$/,
  );
});

test("a whole response keeps every field", () => {
  assert.deepEqual(JSON.parse(exampleResponse(operation(forecast), undefined)!.source), forecast);
});

test("no response is shown when a guide turns it off", () => {
  assert.equal(exampleResponse(operation(forecast), false), undefined);
});

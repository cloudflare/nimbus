import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiOperationPage, JsonValue } from "../src/_internal/api/api-view-types.js";
import { apiExampleMarkdown, exampleResponse, exampleSamples, fieldRows, stringList } from "../src/_internal/api/coordinate-components.js";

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
    ({ message }: Error) =>
      message.includes('has no "humidity_percent". It has: ') && ["location.name", "units", "days.date"].every((path) => message.includes(path)),
  );
});

test("a long example lists only some of its paths", () => {
  const wide = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`metric_number_${i}`, i]));
  assert.throws(
    () => exampleResponse(operation(wide), ["humidity_percent"]),
    ({ message }: Error) => message.endsWith(", and more.") && message.match(/metric_number_/g)!.length === 12,
  );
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
  for (const rate of ["unrelated", null, 7, ["unrelated"], { burst: 9 }, [{ burst: 9 }]] as JsonValue[]) {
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
  assert.deepEqual(Object.entries(JSON.parse(response!.source)), [["__proto__", 60]]);
});

test("a deprecated operation says so in an example's Markdown", () => {
  const ping = { ...operation({ ok: true }), coordinate: "ping", method: "get", path: "/ping", href: "/api/ping/", samples: [] };
  const line = (deprecated: boolean) =>
    apiExampleMarkdown({ operation: { ...ping, deprecated } as ApiOperationPage, coordinate: "ping" }, {}, "/").split("\n")[0];
  assert.match(line(true)!, /\(deprecated\)$/);
  assert.doesNotMatch(line(false)!, /deprecated/);
});

test("an unknown field fails, naming the nearest one or what the list has", () => {
  const field = (name: string) => ({ name, coordinate: `op.query.${name}`, type: "string", children: [], childCount: 0 });
  const list = { coordinate: "op.query", fields: [field("latitude"), field("longitude")] } as unknown as Parameters<typeof fieldRows>[0];
  assert.deepEqual(fieldRows(list, ["longitude"]).map((row) => row.path), ["longitude"]);
  assert.throws(() => fieldRows(list, ["latitud"]), /op\.query has no field "latitud"\. Did you mean "latitude"\?/);
  assert.throws(() => fieldRows(list, ["days"]), /op\.query has no field "days"\. It has: latitude, longitude\.$/);
});

test("a field missing from a list the reference shortens is not called absent", () => {
  const field = (name: string, more = {}) => ({ name, coordinate: `op.${name}`, type: "object", children: [], childCount: 0, ...more });
  const list = (fields: unknown[], total?: number) => ({ coordinate: "op", fields, total }) as unknown as Parameters<typeof fieldRows>[0];
  const shortened = /op lists only some of its fields, and "days" is not among them\./;
  assert.throws(() => fieldRows(list([field("payload")], 1200), ["days"]), shortened);
  assert.throws(() => fieldRows(list([field("payload", { truncated: true, childCount: 1001 })]), ["days"]), shortened);
});

test("a JSON-based media type has paths to pick", () => {
  const response = exampleResponse(operation({ id: 1, name: "a" }, "application/problem+json"), ["id"]);
  assert.deepEqual(JSON.parse(response!.source), { id: 1 });
});

test("a sample is named by its id, language or label, in any case", () => {
  const sample = (id: string, lang: string, label: string) => ({ id, lang, label, source: "" });
  const samples = [sample("Python", "Python", "Python"), sample("Python-2", "Python", "Python (2)"), sample("curl", "curl", "cURL")];
  const named = (name: string) => exampleSamples({ title: "Ping", samples } as unknown as ApiOperationPage, [name])[0]!.id;
  assert.equal(named("Python-2"), "Python-2");
  assert.equal(named("python-2"), "Python-2");
  assert.equal(named("python"), "Python");
  assert.equal(named("cURL"), "curl");
});

test("a named request never falls back to the operation's default samples", () => {
  const page = {
    title: "Create a subscription",
    samples: [{ id: "curl", source: "daily" }],
    requestExamples: [{ id: "weekly", samples: [] }, { id: "omitted" }, { id: "", samples: [{ id: "curl", source: "empty key" }] }],
  } as unknown as ApiOperationPage;
  assert.throws(() => exampleSamples(page, undefined, "weekly"), /no code samples for request example "weekly"/);
  assert.throws(() => exampleSamples(page, undefined, "omitted"), /published without code samples for request example "omitted".*too large.*newer Nimbus/);
  assert.equal(exampleSamples(page, undefined, "")[0]!.source, "empty key");
});

test("a whole response keeps every field", () => {
  assert.deepEqual(JSON.parse(exampleResponse(operation(forecast), undefined)!.source), forecast);
});

test("no response is shown when a guide turns it off", () => {
  assert.equal(exampleResponse(operation(forecast), false), undefined);
});

test("a list of strings reads each one as JavaScript does", () => {
  const source = String.raw`['a\"b', "it\'s", 'say "hi"', "\x41B\u{43}", 'a\\', "tab\tend", '\u{1F600}', "\q"]`;
  assert.deepEqual(stringList(source), ['a"b', "it's", 'say "hi"', "ABC", "a\\", "tab\tend", "😀", "q"]);
  assert.equal(stringList('["a", b]'), undefined);
});

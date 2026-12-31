import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildCoordinateSources } from "../src/_internal/api/citation-index.ts";
import {
  apiFieldsMarkdown,
  loadComponentTargets,
  resolveComponentCoordinate,
  type CoordinateSource,
} from "../src/_internal/api/coordinate-components.ts";
import type { ApiOperationPage } from "../src/_internal/api/api-view-types.ts";
import { componentCoordinates, renderEntryAsMarkdown } from "../src/_internal/transform.ts";
import type { ApiSpec } from "../src/types.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/api/guide-components/${name}`, import.meta.url));
const root = fileURLToPath(new URL(".", import.meta.url));
const api: ApiSpec[] = [
  {
    collection: "api",
    versions: [
      { version: "v2", default: true, spec: fixture("v2.yaml") },
      { version: "v1", spec: fixture("v1.yaml") },
    ],
  },
];
const sources = buildCoordinateSources(api, root);

async function markdown(body: string, filePath = "guide.mdx"): Promise<string> {
  const coordinates = componentCoordinates(body, filePath);
  return renderEntryAsMarkdown(
    { body, filePath },
    { base: "/docs", coordinateTargets: coordinates.length > 0 ? await loadComponentTargets(coordinates, sources) : undefined },
  );
}

const rows = (out: string) => out.split("\n").filter((line) => line.startsWith("| [`"));

test("fields render as a table from the default version, under the site's base", async () => {
  const out = await markdown('<ApiFields coordinate="api:getForecast.query" />');
  const [latitude, units] = rows(out);
  assert.equal(rows(out).length, 3);
  assert.match(latitude!, /^\| \[`latitude`\]\(\/docs\/[^)]*#[^)]*latitude\) \| `number`, required \| /);
  assert.match(units!, /\| `string`, deprecated \| One of `metric`, `imperial`\. Default `"metric"`\. \|$/);
});

test("a prepared version is read as prepared, without its spec", async () => {
  const prepared: CoordinateSource = { coordinates: new Set(["op"]), operation: async () => undefined };
  const read = buildCoordinateSources(
    [{ collection: "big", spec: "./missing.yaml" }, api[0]!],
    root,
    async (target) => (target.namespace === "big" ? prepared : undefined),
  );
  assert.equal(await read("big", undefined), prepared);
  assert.ok((await read("api", undefined))!.coordinates.has("getForecast"));
});

test("a named version's fields come from that version", async () => {
  const out = await markdown('<ApiFields coordinate="api@v1:getForecast.query" />');
  assert.equal(rows(out).length, 1);
  assert.match(rows(out)[0]!, /^\| \[`lat`\]\([^)]*v1[^)]*\) /);
});

test("a field one version has and another lacks fails only where it is missing", async () => {
  await markdown('<ApiFields coordinate="api:getForecast.query" fields={["latitude"]} />');
  await assert.rejects(
    markdown('<ApiFields coordinate="api@v1:getForecast.query" fields={["latitude"]} />'),
    /getForecast\.query has no field "latitude"\. It has: lat\./,
  );
});

test("an unknown version, collection, operation or field list fails with what exists", async () => {
  await assert.rejects(markdown('<ApiExample coordinate="api@v9:getForecast" />'), /no collection "api" with version "v9"/);
  await assert.rejects(markdown('<ApiExample coordinate="billing:getForecast" />'), /no collection "billing"/);
  await assert.rejects(markdown('<ApiExample coordinate="api:getForcast" />'), /names no operation\. Did you mean "api:getForecast"\?/);
  await assert.rejects(markdown('<ApiFields coordinate="api:getForecast.cookie" />'), /has no fields at "getForecast\.cookie"\. It has: getForecast\.query/);
});

test("a list with nothing in it fails instead of rendering an empty table", async () => {
  await assert.rejects(markdown('<ApiFields coordinate="api:getForecast" />'), /has no fields at "getForecast"\. It has: getForecast\.query, getForecast\.response\./);
  await assert.rejects(markdown('<ApiFields coordinate="api:getForecast.query.latitude" />'), /has no fields at "getForecast\.query\.latitude"/);
});

test("an example renders its samples and the picked part of its response", async () => {
  const out = await markdown('<ApiExample coordinate="api:getForecast" response={["location.name"]} />');
  assert.match(out, /^\[Get a forecast\]\(\/docs\/[^)]*\) `GET \/forecast`$/m);
  assert.match(out, /```\w+\n[\s\S]*?\n```/);
  const response = /Response `200`:\n\n```json\n([\s\S]*?)\n```/.exec(out);
  assert.deepEqual(JSON.parse(response![1]!), { location: { name: "Oslo" } });
});

test("a named request generates samples from the selected body", async () => {
  const request = '<ApiExample coordinate="api:createSubscription"';
  const ordinary = await markdown(request + ' samples={["curl"]} />');
  assert.match(ordinary, /"interval":\s*"day"/);
  assert.doesNotMatch(ordinary, /"week"/);

  const weekly = await markdown(request + ' example="weekly" samples={["python"]} response={["id"]} />');
  assert.match(weekly, /"interval":\s*"week"/);
  assert.doesNotMatch(weekly, /"day"|"active"/);
  assert.match(weekly, /"id": 42/);
  const escaped = await markdown(request + String.raw` example={"\u0077eekly"} samples={["python"]} response={["id"]} />`);
  assert.equal(escaped, weekly);

  const monthly = await markdown(request + ' example="monthly" samples={["curl"]} response={false} />');
  assert.match(monthly, /curl .*POST/);
  assert.match(monthly, /"interval":\s*"month"/);
  assert.doesNotMatch(monthly, /"day"|Response/);
});

test("a guide must name an existing request example with a literal key", async () => {
  const request = '<ApiExample coordinate="api:createSubscription"';
  await assert.rejects(markdown(request + ' example="wekly" />'), /no request example "wekly".*Did you mean "weekly"/);
  await assert.rejects(markdown(request + ' example=" weekly " />'), /no request example " weekly "/);
  await assert.rejects(markdown(request + ' example="" />'), /no request example ""/);
  await assert.rejects(markdown(request + ' example />'), /takes example as a string/);
  await assert.rejects(markdown(request + ' example={key} />'), /takes example as a string/);
  await assert.rejects(markdown(request + ' example="weekly" samples={["ruby"]} />'), /no "ruby" sample/);
});

test("an example without its response, and one with an unknown sample or path", async () => {
  assert.doesNotMatch(await markdown('<ApiExample coordinate="api:getForecast" response={false} />'), /Response/);
  await assert.rejects(markdown('<ApiExample coordinate="api:getForecast" samples={["cobol"]} />'), /has no "cobol" sample\. It has: /);
  await assert.rejects(markdown('<ApiExample coordinate="api:getForecast" response={["days.low"]} />'), /example has no "days\.low"/);
});

test("operations render as links, a deprecated one marked", async () => {
  const out = await markdown('<ApiOperations coordinates={["api:getForecast", "api:ping", "api@v1:getForecast"]} />');
  const lines = out.split("\n").filter((line) => line.startsWith("- "));
  assert.equal(lines.length, 3);
  assert.doesNotMatch(lines[0]!, /deprecated/);
  assert.match(lines[1]!, /^- \[Ping\]\(\/docs\/[^)]*\) `GET \/ping` \(deprecated\)$/);
  assert.match(lines[2]!, /v1/);
});

test("an operation id that holds dots resolves, with its field lists", async () => {
  const out = await markdown('<ApiFields coordinate="api:zones.list.query" />');
  assert.match(rows(out)[0]!, /^\| \[`page`\]/);
});

test("spec text cannot start a heading or break a table row", async () => {
  const out = await markdown(
    '<ApiExample coordinate="api:getForecast" response={false} />\n\n<ApiFields coordinate="api:getForecast.query" />',
  );
  assert.doesNotMatch(out, /^(#|- )/m);
  assert.match(out, /^\\- Python \\# Injected:$/m);
  assert.match(out, /Latitude \\\| in degrees\. # Not a heading \|$/m);
  assert.equal(rows(out).length, 3);
  for (const row of rows(out)) assert.equal(row.split(/(?<!\\)\|/).length, 5, row);
});

test("an escaped pipe stays escaped, and each value stays distinct", async () => {
  const mode = rows(await markdown('<ApiFields coordinate="api:getForecast.query" fields={["mode"]} />'))[0]!;
  assert.ok(mode.endsWith(' | Fast\\|slow, already escaped. One of `a  b`, `a b`, `a\\|b`, `"a\\\\\\u007cb"`. |'), mode);
  assert.equal(mode.split(/(?<!\\)\|/).length, 5);
});

test("values that hold an escaped pipe keep their boundaries and spacing", () => {
  const row = (values: unknown[], fallback?: unknown) => {
    const field = { name: "id", coordinate: "op.query.id", type: "string", children: [], childCount: 0, enum: values, default: fallback };
    const operation = { title: "Op", coordinate: "op", href: "/api/op/", parameters: [{ location: "query", fields: [field] }], body: [], responses: [] };
    return rows(apiFieldsMarkdown({ operation: operation as unknown as ApiOperationPage, coordinate: "op.query" }, undefined, "/"))[0]!;
  };
  assert.notEqual(row(["a\\|b, c\\|d"]), row(["a\\|b", "c\\|d"]));
  assert.notEqual(row(["a  b\\|c"]), row(["a b\\|c"]));
  assert.match(row(["x"], "a  b\\|c"), /Default `"a  b\\\\\\u007cc"`\./);
  assert.equal(row(["a\\|b", "c\\|d"]).split(/(?<!\\)\|/).length, 5);
  assert.match(row(["", "asc"]), /One of `""`, `asc`\./);
  const [plain, quoted] = /One of (.+), (`.+`)\. \|$/.exec(row(["a\\|b", '"a\\\\\\u007cb"']))!.slice(1);
  assert.notEqual(plain, quoted);
});

test("a long run of backslashes in a description renders quickly", async () => {
  const field = { name: "id", coordinate: "op.query.id", type: "string", children: [], childCount: 0, description: "\\".repeat(200_000) };
  const operation = { title: "Op", coordinate: "op", href: "/api/op/", parameters: [{ location: "query", fields: [field] }], body: [], responses: [] };
  const started = performance.now();
  apiFieldsMarkdown({ operation: operation as unknown as ApiOperationPage, coordinate: "op.query" }, undefined, "/");
  assert.ok(performance.now() - started < 1000);
});

test("props must be written out, as expressions", async () => {
  await assert.rejects(markdown('<ApiExample coordinate="api:ping" {...{ response: false }} />'), /takes each prop once, written out, not spread/);
  await assert.rejects(markdown('<ApiExample coordinate="api:ping" response={false} response="false" />'), /takes each prop once/);
  await assert.rejects(markdown('<ApiExample coordinate="api:ping" response="false" />'), /takes response as a list of strings/);
  await assert.rejects(markdown('<ApiFields coordinate="api:getForecast.query" fields="latitude" />'), /takes fields as a list of strings/);
  await assert.rejects(markdown("<ApiFields />"), /needs a coordinate/);
});

test("a component inside a sentence fails, and one without loaded coordinates says how to load them", async () => {
  await assert.rejects(markdown('See <ApiExample coordinate="api:ping" /> here.'), /is a block/);
  assert.throws(
    () => renderEntryAsMarkdown({ body: '<ApiExample coordinate="api:ping" />', filePath: "guide.mdx" }),
    /needs its coordinates loaded/,
  );
});

test("a plain Markdown page that shows a component as code is left alone", async () => {
  const body = 'Write it like this:\n\n    <ApiExample coordinate="api:missing" />\n\n<img src="a.png">\n\n`<ApiFields />`\n';
  assert.deepEqual(componentCoordinates(body, "page.md"), []);
  assert.match(await markdown(body, "page.md"), /<ApiExample coordinate="api:missing" \/>/);
});

function fakeSource(operations: Record<string, object>): () => Promise<CoordinateSource> {
  return async () => ({
    coordinates: new Set(Object.keys(operations)),
    operation: async (coordinate) =>
      ({ title: coordinate, coordinate, parameters: [], body: [], responses: [], ...operations[coordinate] }) as unknown as ApiOperationPage,
  });
}

test("a field of one operation is found when another operation's id is its prefix", async () => {
  const part = { name: "part", coordinate: "ping.query.id.part", type: "string", children: [], childCount: 0 };
  const id = { name: "id", coordinate: "ping.query.id", type: "object", children: [part], childCount: 1 };
  const source = fakeSource({ ping: { parameters: [{ location: "query", fields: [id] }] }, "ping.query": {} });
  const target = await resolveComponentCoordinate("api:ping.query.id", source);
  assert.equal(target.operation.coordinate, "ping");
  await assert.rejects(resolveComponentCoordinate("api:ping.query", source), /is ambiguous: it names something on both "ping\.query" and "ping"/);
  await assert.rejects(resolveComponentCoordinate("api:ping.query.name", source), /has no fields at "ping\.query\.name"/);
});

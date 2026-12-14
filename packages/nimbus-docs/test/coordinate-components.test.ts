import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiOperationPage, JsonValue } from "../src/_internal/api/api-view-types.js";
import { exampleResponse } from "../src/_internal/api/coordinate-components.js";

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

test("a path with nothing near it fails without a suggestion", () => {
  assert.throws(() => exampleResponse(operation(forecast), ["humidity_percent"]), /has no "humidity_percent"\.$/);
});

test("a key that holds a dot is picked whole", () => {
  const response = exampleResponse(operation({ "rate.limit": 60, rate: { limit: 5 } }), ["rate.limit"]);
  assert.deepEqual(JSON.parse(response!.source), { "rate.limit": 60, rate: { limit: 5 } });
});

test("a whole response keeps every field", () => {
  assert.deepEqual(JSON.parse(exampleResponse(operation(forecast), undefined)!.source), forecast);
});

test("no response is shown when a guide turns it off", () => {
  assert.equal(exampleResponse(operation(forecast), false), undefined);
});

import { test } from "node:test";
import assert from "node:assert/strict";

import { prepareApiPageCode } from "../src/_internal/api-loader.js";
import {
  isPreparedApiPage,
  preparedApiVersion,
} from "../src/_internal/api/prepared.js";
import { buildApiModel, getApiPageProps } from "../src/api/index.js";

test("prepares every named request example", async () => {
  const model = await buildApiModel({
    collection: "named-examples",
    samples: { keepGenerated: ["curl"] },
    spec: {
      openapi: "3.1.0",
      info: { title: "Named examples", version: "1" },
      paths: {
        "/status": {
          patch: {
            operationId: "changeStatus",
            "x-codeSamples": [
              { lang: "python", example: "resume", source: "client.resume()" },
            ],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { status: { type: "string" } },
                  },
                  examples: {
                    pause: { value: { status: "pause" } },
                    resume: { value: { status: "resume" } },
                  },
                },
              },
            },
            responses: { "200": { description: "ok" } },
          },
        },
      },
    },
  });
  const page = await prepareApiPageCode(getApiPageProps(model, "changeStatus"));
  assert.equal(page.kind, "operation");
  if (page.kind !== "operation") return;
  assert.equal(page.requestExamples?.length, 2);
  const resume = page.requestExamples?.find((example) => example.id === "resume")?.samples;
  assert.ok(resume);
  assert.deepEqual(resume.map((sample) => sample.lang), ["python", "curl"]);
  assert.equal(resume[0]!.source, "client.resume()");
  assert.match(resume[1]!.source, /"resume"/);
  assert.ok(resume.every((sample) => sample.highlightedHtml?.includes("<pre")));
  assert.ok(!page.samples.some((sample) => sample.source === "client.resume()"));
  assert.ok(
    page.requestExamples?.every((example) =>
      example.highlightedHtml?.includes("<pre"),
    ),
  );
  const prepared = { version: preparedApiVersion, page, navEntryId: page.coordinate };
  assert.ok(isPreparedApiPage(prepared));
  delete resume[0]!.highlightedHtml;
  assert.ok(!isPreparedApiPage(prepared));
});

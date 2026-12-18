// Response headers declared in an OpenAPI document reach the page model, the
// generated Markdown and the citation index: the Header Object follows the
// Parameter Object's shape (description, schema, example, object fields) under
// its own `<op>.response.<status>.header.<name>` coordinate, never mixed into
// the body's fields.

import { test, describe, before } from "node:test";
import assert from "node:assert/strict";

import {
  buildApiModel,
  getApiFieldCitations,
  getApiPageProps,
  renderApiPageMarkdown,
  type ApiModel,
  type ApiOperationPage,
} from "../src/api/index.js";
import { unwrapModel } from "../src/_internal/api/model-handle.js";

function specWith(paths: string, components = ""): string {
  return `
openapi: 3.1.0
info: { title: T, version: "1" }
paths:
${paths}
${components}`;
}

const REPRO = specWith(`  /things:
    post:
      operationId: createThing
      summary: Create a thing
      responses:
        "200":
          description: Created.
          content:
            application/json:
              schema:
                type: object
                properties:
                  id: { type: string }
        "429":
          description: Too many requests.
          headers:
            Retry-After:
              description: Seconds to wait before sending the request again.
              schema:
                type: integer
                example: 60
          content:
            application/json:
              schema:
                type: object
                properties:
                  error: { type: string }`);

describe("response headers: declared headers reach the page, Markdown and citations", () => {
  let model: ApiModel;
  let page: ApiOperationPage;

  before(async () => {
    model = await buildApiModel({ collection: "headers", label: "headers.yaml", spec: REPRO });
    page = getApiPageProps(model, "createThing") as ApiOperationPage;
  });

  test("the 429 response carries Retry-After in headers, not in the body fields", () => {
    const tooMany = page.responses.find((r) => r.status === "429")!;
    assert.equal(tooMany.headers?.length, 1);
    const header = tooMany.headers![0]!;
    assert.equal(header.coordinate, "createThing.response.429.header.Retry-After");
    assert.equal(header.name, "Retry-After");
    assert.equal(header.type, "integer");
    assert.equal(header.required, false);
    assert.equal(header.description, "Seconds to wait before sending the request again.");
    assert.match(header.descriptionHtml ?? "", /Seconds to wait/);
    assert.equal(header.example, 60);
    assert.ok(header.anchor, "the header is a citable anchor");
    assert.deepEqual(tooMany.fields.map((f) => f.name), ["error"], "the body fields are unchanged");
  });

  test("a response with no declared headers has no headers key", () => {
    const ok = page.responses.find((r) => r.status === "200")!;
    assert.equal("headers" in ok, false);
  });

  test("Markdown renders the headers under a Headers block", () => {
    const md = renderApiPageMarkdown(page);
    const block = md.slice(md.indexOf("### 429"));
    assert.match(
      block,
      /Headers:\n\n- `Retry-After` \(`createThing\.response\.429\.header\.Retry-After`; integer, optional\) — Seconds to wait before sending the request again\.\n {2}- example: `60`/,
    );
  });

  test("the header coordinate is a live citation target", () => {
    const cite = getApiFieldCitations(model).find(
      (c) => c.coordinate === "createThing.response.429.header.Retry-After",
    );
    assert.ok(cite, "header citation exists");
    assert.equal(cite!.anchor, "createThing.response.429.header.Retry-After");
  });

  test("the header is a registered node pointing back at the spec", () => {
    const node = unwrapModel(model).nodes.get("createThing.response.429.header.Retry-After");
    assert.ok(node, "the header has its own model node");
    assert.equal(node!.parent, "createThing.response.429");
    assert.equal(node!.source, "#/paths/~1things/post/responses/429/headers/Retry-After");
  });

  test("the page stays JSON round-trippable", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(page)), page);
  });
});

describe("response headers: Content-Type is ignored, and a content-typed header keeps its schema", () => {
  test("a Content-Type header is ignored, as OpenAPI requires", async () => {
    const model = await buildApiModel({
      collection: "ct",
      spec: specWith(`  /things:
    get:
      operationId: getThing
      responses:
        "200":
          description: ok
          headers:
            Content-Type:
              description: Ignored.
              schema: { type: string }
            X-Ok:
              schema: { type: string }`),
    });
    const page = getApiPageProps(model, "getThing") as ApiOperationPage;
    assert.deepEqual(page.responses[0]!.headers?.map((h) => h.name), ["X-Ok"]);
  });

  test("a header with `content` instead of `schema` keeps its fields", async () => {
    const model = await buildApiModel({
      collection: "content",
      spec: specWith(`  /things:
    get:
      operationId: getThing
      responses:
        "200":
          description: ok
          headers:
            X-Json:
              description: JSON header.
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      ok: { type: boolean }`),
    });
    const page = getApiPageProps(model, "getThing") as ApiOperationPage;
    const header = page.responses[0]!.headers![0]!;
    assert.equal(header.name, "X-Json");
    assert.equal(header.type, "object");
    assert.deepEqual(header.children.map((c) => c.name), ["ok"]);
    assert.equal(header.children[0]!.coordinate, "getThing.response.200.header.X-Json.ok");
  });
});

describe("response headers: a response without content still lists its headers", () => {
  test("204 with X-Request-Id has headers and an empty field list", async () => {
    const model = await buildApiModel({
      collection: "nocontent",
      spec: specWith(`  /things/{id}:
    delete:
      operationId: deleteThing
      responses:
        "204":
          description: No content.
          headers:
            X-Request-Id:
              description: Trace id.
              schema: { type: string }`),
    });
    const page = getApiPageProps(model, "deleteThing") as ApiOperationPage;
    const [noContent] = page.responses;
    assert.deepEqual(noContent!.fields, []);
    assert.deepEqual(noContent!.headers?.map((h) => h.name), ["X-Request-Id"]);
    assert.equal(noContent!.headers![0]!.coordinate, "deleteThing.response.204.header.X-Request-Id");
    assert.match(renderApiPageMarkdown(page), /Headers:\n\n- `X-Request-Id` \(`deleteThing\.response\.204\.header\.X-Request-Id`; string, optional\) — Trace id\./);
  });
});

describe("response headers: a $ref response and a $ref header resolve", () => {
  test("components/responses and components/headers both land on the page", async () => {
    const model = await buildApiModel({
      collection: "refs",
      spec: specWith(
        `  /things:
    get:
      operationId: getThing
      responses:
        "429":
          $ref: "#/components/responses/TooMany"`,
        `components:
  headers:
    RetryAfter:
      description: Seconds to wait.
      schema: { type: integer, example: 30 }
  responses:
    TooMany:
      description: Slow down.
      headers:
        Retry-After:
          $ref: "#/components/headers/RetryAfter"
      content:
        application/json:
          schema:
            type: object
            properties:
              error: { type: string }`,
      ),
    });
    const page = getApiPageProps(model, "getThing") as ApiOperationPage;
    const tooMany = page.responses.find((r) => r.status === "429")!;
    assert.equal(tooMany.description, "Slow down.");
    assert.equal(tooMany.headers?.length, 1);
    assert.equal(tooMany.headers![0]!.coordinate, "getThing.response.429.header.Retry-After");
    assert.equal(tooMany.headers![0]!.type, "integer");
    assert.equal(tooMany.headers![0]!.example, 30);
    assert.equal(tooMany.headers![0]!.description, "Seconds to wait.");
    assert.deepEqual(tooMany.fields.map((f) => f.name), ["error"]);
  });
});

describe("response headers: names with dots, object fields and union branches", () => {
  let model: ApiModel;
  let page: ApiOperationPage;

  before(async () => {
    model = await buildApiModel({
      collection: "shapes",
      spec: specWith(
        `  /things:
    put:
      operationId: putThing
      responses:
        "200":
          description: ok
          headers:
            X.Info:
              description: Dotted header.
              schema:
                type: object
                properties:
                  region: { type: string, description: Region. }
            X-Rate:
              description: One of two.
              schema:
                oneOf:
                  - $ref: "#/components/schemas/Window"
                  - type: integer`,
        `components:
  schemas:
    Window:
      type: object
      properties:
        seconds: { type: integer }`,
      ),
    });
    page = getApiPageProps(model, "putThing") as ApiOperationPage;
  });

  test("a dotted header name keeps its full name", () => {
    const info = page.responses[0]!.headers![0]!;
    assert.equal(info.name, "X.Info");
    assert.equal(info.coordinate, "putThing.response.200.header.X.Info");
  });

  test("an object header lists its fields as citable children", () => {
    const info = page.responses[0]!.headers![0]!;
    assert.equal(info.type, "object");
    assert.deepEqual(info.children.map((c) => c.name), ["region"]);
    assert.equal(info.children[0]!.coordinate, "putThing.response.200.header.X.Info.region");
    assert.ok(
      getApiFieldCitations(model).some(
        (c) => c.coordinate === "putThing.response.200.header.X.Info.region",
      ),
      "the nested header field is citable",
    );
  });

  test("a union header keeps its named branch", () => {
    const rate = page.responses[0]!.headers![1]!;
    assert.equal(rate.name, "X-Rate");
    assert.equal(rate.type, "one of");
    assert.deepEqual(rate.union?.variants.map((v) => v.label), ["Window", "integer"]);
    assert.deepEqual(rate.union?.variants[0]?.fields?.map((f) => f.name), ["seconds"]);
  });

  test("headers stay in declaration order", () => {
    assert.deepEqual(page.responses[0]!.headers!.map((h) => h.name), ["X.Info", "X-Rate"]);
  });
});
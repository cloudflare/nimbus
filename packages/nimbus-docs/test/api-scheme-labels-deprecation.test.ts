import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import {
  buildApiModel,
  getApiPageProps,
  renderApiPageMarkdown,
  type ApiModel,
  type ApiOperationPage,
} from "../src/api/index.js";
import { renderMarkdown } from "../src/markdown/render.js";
import { buildRequestPlan } from "../src/_internal/api/request-plan.js";
import { foldAllOf, parameterDeprecated } from "../src/_internal/api/schema-algebra.js";

const spec = {
  openapi: "3.1.0",
  info: { title: "Records", version: "1" },
  components: {
    securitySchemes: {
      api_token: {
        type: "http",
        scheme: "bearer",
        "x-displayName": "API Token",
        description: "The preferred way to authenticate. [Create a token](https://example.com/tokens).",
      },
      api_key: { type: "apiKey", in: "header", name: "X-Auth-Key" },
    },
  },
  paths: {
    "/records": {
      get: {
        operationId: "recordsList",
        summary: "List records",
        security: [{ api_token: [] }, { api_key: [] }],
        parameters: [
          { name: "max_cost", in: "query", schema: { type: "number", deprecated: true } },
          { name: "kept", in: "query", deprecated: false, schema: { type: "string", deprecated: true } },
          { name: "plain", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "ok" } },
      },
    },
  },
} as Record<string, never>;

describe("security schemes carry their display name and description", () => {
  let model: ApiModel;
  let page: ApiOperationPage;
  before(async () => {
    model = await buildApiModel({ collection: "records", spec, label: "records" });
    page = getApiPageProps(model, "recordsList") as ApiOperationPage;
  });

  test("the view has the label, the Markdown description and its HTML", () => {
    const [token] = page.auth[0]!;
    assert.equal(token!.label, "API Token");
    assert.match(token!.description!, /preferred way/);
    assert.match(token!.descriptionHtml!, /<a href="https:\/\/example\.com\/tokens">Create a token<\/a>/);
    const [key] = page.auth[1]!;
    assert.equal(key!.label, undefined);
    assert.equal(key!.description, undefined);
  });

  test("the Markdown names a scheme by its label, its key beside it, then its description", () => {
    const md = renderApiPageMarkdown(page);
    assert.match(md, /^- \*\*API Token\*\* \(`api_token`\), http bearer, header `Authorization`\n\n  The preferred way to authenticate\. \[Create a token\]\(https:\/\/example\.com\/tokens\)\.$/m);
    assert.match(md, /- `api_key`, apiKey, in header, header `X-Auth-Key`$/m);
  });

  test("a label's Markdown punctuation is escaped, so it can't break the line", () => {
    const md = renderApiPageMarkdown({
      ...page,
      auth: [[{ ...page.auth[0]![0]!, label: "Token **spoof** `x`", description: "Line one.\n\nLine two." }]],
    });
    assert.match(md, /^- \*\*Token \\\*\\\*spoof\\\*\\\* \\`x\\`\*\* \(`api_token`\), http bearer, header `Authorization`\n\n  Line one\.\n\n  Line two\.$/m);
  });

  test("a parameter deprecated only on its schema is deprecated; its own false wins", () => {
    const query = page.parameters.find((g) => g.location === "query")!;
    const byName = new Map(query.fields.map((f) => [f.name, f]));
    assert.equal(byName.get("max_cost")!.deprecated, true);
    assert.notEqual(byName.get("kept")!.deprecated, true);
    assert.notEqual(byName.get("plain")!.deprecated, true);
  });
});

describe("an image quoted in a description", () => {
  test("with a source the sanitizer drops, it reads as the text that was written", () => {
    const html = renderMarkdown('Reference the attachment in HTML via cid: URI (e.g., <img src="cid:logo">).');
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&#x3C;img src="cid:logo">/);
  });

  test("without a source, it reads as text too", () => {
    assert.doesNotMatch(renderMarkdown("An empty <img> tag."), /<img/);
  });

  test("whatever the sanitizer would empty reads as text: odd case, leading space, a digit-led scheme", () => {
    for (const src of ["HTTPS://example.com/a.png", " https://example.com/a.png", "1abc:foo"]) {
      const html = renderMarkdown(`<img src="${src}">`);
      assert.doesNotMatch(html, /<img/, src);
    }
  });

  test("relative and protocol-relative sources stay images", () => {
    assert.match(renderMarkdown('<img src="/logo.png">'), /<img src="\/logo\.png">/);
    assert.match(renderMarkdown('<img src="//cdn.example.com/a.png">'), /<img src="\/\/cdn\.example\.com\/a\.png">/);
  });

  test("with an http source, it stays an image", () => {
    assert.match(renderMarkdown('<img src="https://example.com/a.png" alt="A">'), /<img src="https:\/\/example\.com\/a\.png" alt="A">/);
  });
});

describe("a scheme description in the Markdown keeps its structure", () => {
  const exportWith = async (descriptions: Record<string, string>) => {
    const withDescriptions = structuredClone(spec) as Record<string, any>;
    for (const [key, description] of Object.entries(descriptions)) withDescriptions.components.securitySchemes[key].description = description;
    const model = await buildApiModel({ collection: "records", spec: withDescriptions as Record<string, never>, label: "records" });
    return renderApiPageMarkdown(getApiPageProps(model, "recordsList") as ApiOperationPage);
  };

  test("a scheme's reference link resolves, its definition kept in its block", async () => {
    const md = await exportWith({ api_token: "Use [setup][s].\n\n[s]: https://example.com/token" });
    assert.match(renderMarkdown(md), /<a href="https:\/\/example\.com\/token">setup<\/a>/);
  });

  test("in a combined alternative, each description sits under its own scheme", async () => {
    const combined = structuredClone(spec) as Record<string, any>;
    combined.paths["/records"].get.security = [{ api_token: [], api_key: [] }, { api_token: [] }];
    combined.components.securitySchemes.api_key.description = "Send the key with every request.";
    delete combined.components.securitySchemes.api_token.description;
    const model = await buildApiModel({ collection: "records", spec: combined as Record<string, never>, label: "records" });
    const md = renderApiPageMarkdown(getApiPageProps(model, "recordsList") as ApiOperationPage);
    assert.match(md, /\*\*and\*\* `api_key`[^\n]*\n\n {2}- `api_key`\n\n {4}Send the key with every request\./);
  });

  test("two schemes sharing a display name are told apart by their keys", async () => {
    const shared = structuredClone(spec) as Record<string, any>;
    shared.paths["/records"].get.security = [{ api_token: [], api_key: [] }, { api_token: [] }];
    shared.components.securitySchemes.api_key["x-displayName"] = "API Token";
    shared.components.securitySchemes.api_key.description = "Send the key with every request.";
    delete shared.components.securitySchemes.api_token.description;
    const model = await buildApiModel({ collection: "records", spec: shared as Record<string, never>, label: "records" });
    const md = renderApiPageMarkdown(getApiPageProps(model, "recordsList") as ApiOperationPage);
    assert.match(md, /\n {2}- \*\*API Token\*\* \(`api_key`\)\n\n {4}Send the key with every request\./);
  });

  test("a description that opens with an indented code example keeps it as code", async () => {
    const md = await exportWith({ api_token: "    curl -H \"Authorization: Bearer $TOKEN\"\n    https://api.example.com\n\nThen call the API." });
    assert.match(renderMarkdown(md), /<pre><code>curl -H "Authorization: Bearer \$TOKEN"\nhttps:\/\/api\.example\.com\n<\/code><\/pre>/);
  });

  test("a label reads as written, whatever Markdown or entities it contains", async () => {
    const model = await buildApiModel({ collection: "records", spec, label: "records" });
    const own = getApiPageProps(model, "recordsList") as ApiOperationPage;
    const md = renderApiPageMarkdown({ ...own, auth: [[{ scheme: "t", type: "http", scopes: [], label: "Token ~~Old~~ &copy;" }]] });
    assert.match(renderMarkdown(md), /<strong>Token ~~Old~~ &#x26;copy;<\/strong>/);
  });
});

describe("a parameter's deprecation reads the same on the page and in Try it", () => {
  const param = (p: Record<string, unknown>) => ({ name: "q", in: "query", ...p }) as never;

  test("a schema under content counts, and the parameter's own false still wins", () => {
    assert.equal(parameterDeprecated(param({ content: { "application/json": { schema: { type: "object", deprecated: true } } } })), true);
    assert.equal(parameterDeprecated(param({ deprecated: false, schema: { type: "string", deprecated: true } })), false);
    assert.equal(parameterDeprecated(param({ schema: { type: "string" } })), undefined);
  });

  test("any allOf branch marking it deprecated is enough, in either order", () => {
    for (const allOf of [[{ deprecated: true }, { deprecated: false }], [{ deprecated: false }, { deprecated: true }]]) {
      assert.equal(foldAllOf({ allOf } as never).deprecated, true);
      assert.equal(parameterDeprecated(param({ schema: { allOf } })), true);
    }
  });

  test("Try it marks the same parameters", () => {
    const params = [
      param({ name: "a", schema: { type: "string", deprecated: true } }),
      param({ name: "b", content: { "application/json": { schema: { deprecated: true } } } }),
      param({ name: "c", deprecated: false, schema: { deprecated: true } }),
    ];
    const plan = buildRequestPlan({
      id: "x", send: "direct" as never, method: "get", path: "/x", servers: [], params,
      sampleValues: new Map(), media: [], bodyRequired: false, auth: [],
    });
    assert.deepEqual(plan.params.map((p) => [p.name, p.deprecated === true]), [["a", true], ["b", true], ["c", false]]);
  });
});

describe("an image the sanitizer would empty", () => {
  test("inside a picture with a source, it stays an image", () => {
    const html = renderMarkdown('<picture><source srcset="/logo.webp"><img alt="Logo"></picture>');
    assert.match(html, /<picture><source srcset="\/logo\.webp"><img alt="Logo"><\/picture>/);
  });

  test("written as Markdown, it reads as its alt text", () => {
    const html = renderMarkdown("![Company logo](cid:logo)");
    assert.doesNotMatch(html, /<img|&#x3C;img/);
    assert.match(html, /Company logo/);
  });
});

describe("an image the sanitizer would empty, in more shapes", () => {
  test("a picture without a usable source still reads as text", () => {
    assert.doesNotMatch(renderMarkdown('<picture><img src="cid:logo"></picture>'), /<img/);
  });

  test("a multi-line image in a blockquote reads as the text that was written", () => {
    const html = renderMarkdown('> See\n> <img\n> src="cid:logo">');
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&#x3C;img/);
  });

  test("an image with alt text reads as its alt text, raw HTML or Markdown alike", () => {
    assert.match(renderMarkdown('<img src="cid:l" alt="Logo"> and ![Brand](cid:l)'), /<p>Logo and Brand<\/p>/);
  });

  test("a picture keeps its image only after a source with a candidate", () => {
    assert.doesNotMatch(renderMarkdown('<picture><img src="cid:logo"><source srcset="/logo.webp"></picture>'), /<img/);
    assert.doesNotMatch(renderMarkdown('<picture><source srcset=" "><img src="cid:logo"></picture>'), /<img/);
  });
});

test("a field deprecated by any allOf branch shows as deprecated", async () => {
  const model = await buildApiModel({
    collection: "records",
    label: "records",
    spec: {
      openapi: "3.1.0",
      info: { title: "Records", version: "1" },
      paths: {
        "/r": {
          post: {
            operationId: "create",
            requestBody: {
              content: {
                "application/json": {
                  schema: { type: "object", properties: { old: { allOf: [{ deprecated: true }, { type: "string", deprecated: false }] } } },
                },
              },
            },
            responses: { "200": { description: "ok" } },
          },
        },
      },
    } as Record<string, never>,
  });
  const op = getApiPageProps(model, "create") as ApiOperationPage;
  assert.equal(op.body.find((f) => f.name === "old")?.deprecated, true);
});

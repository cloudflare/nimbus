// The HTTP sample boundary: requests built by hand, with no OpenAPI front-end,
// render in every language, and the HTTP modules import nothing protocol- or
// page-specific.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { sampleClientUnavailable, startSampleCapture } from "./_api-sample-wire.js";
import { placeholder, text, type SampleRequest } from "../src/_internal/api/http-sample.js";
import { HTTP_SAMPLE_TARGETS, renderCurl, renderFetch, renderPython, sampleUrl } from "../src/_internal/api/http-sample-render.js";

const get: SampleRequest = {
  method: "GET",
  url: [text("https://API.example.com/v1/items/"), placeholder("id")],
  query: [{ name: "limit", value: [text("10")] }],
  headers: [{ name: "X-API-Key", value: [placeholder("X-API-Key", true)] }],
  cookies: [],
};

describe("HTTP sample renderers, without an API front-end", () => {
  test("every target renders a hand-built request", () => {
    assert.deepEqual(HTTP_SAMPLE_TARGETS.map((t) => t.lang), ["curl", "typescript", "python"]);
    for (const target of HTTP_SAMPLE_TARGETS) assert.ok(target.render(get), target.lang);
  });

  test("cURL", () => {
    assert.equal(
      renderCurl(get),
      [
        "curl --request GET \\",
        "  --url 'https://api.example.com/v1/items/<id>?limit=10' \\",
        "  --header 'X-API-Key: <X-API-Key>'",
      ].join("\n"),
    );
  });

  test(
    "cURL accepts a HEAD response with a nonzero Content-Length",
    { skip: sampleClientUnavailable.curl },
    async (t) => {
      const capture = await startSampleCapture();
      t.after(() => capture.close());
      const source = renderCurl({ ...get, method: "HEAD", url: [text(capture.origin)] })!;
      await capture.run({ lang: "curl", source }, { methods: ["HEAD"] });
    },
  );

  test("TypeScript prints the status for empty responses and parses only JSON bodies", async () => {
    const run = (response: Response) =>
      new Promise<unknown>((resolve, reject) => {
        const sample = new Function("fetch", "console", renderFetch(get)!);
        sample(async () => response, { log: resolve, error: reject });
      });
    assert.equal(await run(new Response(null, { status: 204 })), 204);
    assert.equal(await run(new Response("", { headers: { "Content-Type": "application/json" } })), 200);
    assert.equal(await run(new Response("ENGM")), "ENGM");
    assert.equal(await run(new Response("false")), "false");
    assert.deepEqual(await run(Response.json({ ok: true })), { ok: true });
    const headers = { "Content-Type": "application/problem+json; charset=utf-8" };
    assert.deepEqual(await run(new Response('{"status":400}', { headers, status: 400 })), { status: 400 });
    await assert.rejects(run(new Response("invalid", { headers })), SyntaxError);
  });

  test("TypeScript (fetch)", () => {
    assert.equal(
      renderFetch(get),
      [
        "const url = 'https://api.example.com/v1/items/<id>?limit=10';",
        "const options = {method: 'GET', headers: {'X-API-Key': '<X-API-Key>'}};",
        "",
        "fetch(url, options)",
        "  .then(async res => {",
        "    const text = await res.text();",
        "    if (!text) return res.status;",
        "    const type = res.headers.get('content-type')?.replace(/;.*/, '').trim() ?? '';",
        "    return /^(application|text)\\/(x-)?json$|\\+json$/i.test(type) ? JSON.parse(text) : text;",
        "  })",
        "  .then(data => console.log(data))",
        "  .catch(err => console.error(err));",
      ].join("\n"),
    );
  });

  test("Python (requests)", () => {
    assert.equal(
      renderPython(get),
      [
        "import requests",
        "",
        'url = "https://api.example.com/v1/items/<id>?limit=10"',
        "",
        'headers = {"X-API-Key": "<X-API-Key>"}',
        "",
        "response = requests.get(url, headers=headers)",
        "",
        "print(response.text)",
      ].join("\n"),
    );
  });

  test("a placeholder is never encoded, and text that looks like one is", () => {
    const url = sampleUrl({
      url: [text("https://x.test/a/<id>/"), placeholder("id")],
      query: [{ name: "q", value: [text("<id>")] }, { name: "p", value: [placeholder("p")] }],
    });
    assert.deepEqual(url, [
      { text: "https://x.test/a/%3Cid%3E/" },
      { placeholder: "id" },
      { text: "?q=%3Cid%3E&p=" },
      { placeholder: "p" },
    ]);
  });

  test("the options object wraps when its one line passes 80 characters, placeholder names included", () => {
    const request: SampleRequest = {
      method: "GET",
      url: [text("https://x.test/")],
      query: [],
      headers: [
        { name: "X-Auth-Email", value: [placeholder("X-Auth-Email", true)] },
        { name: "X-Auth-Key", value: [placeholder("X-Auth-Key", true)] },
      ],
      cookies: [],
    };
    assert.match(renderFetch(request)!, /const options = \{\n {2}method: 'GET',\n {2}headers: \{'X-Auth-Email': '<X-Auth-Email>', 'X-Auth-Key': '<X-Auth-Key>'\}\n\};/);
  });

  test("bodies: JSON, form, text and multipart", () => {
    const post = (body: SampleRequest["body"], headers: SampleRequest["headers"] = []): SampleRequest =>
      ({ method: "POST", url: [text("https://x.test/v1")], query: [], headers, cookies: [], body });
    const json = post({ kind: "json", mediaType: "application/json", value: { name: "it's a longer name" } }, [{ name: "Content-Type", value: [text("application/json")] }]);
    assert.match(renderCurl(json)!, /--data @- <<'EOF'\n\{\n {2}"name": "it's a longer name"\n\}\nEOF$/);
    assert.match(renderPython(json)!, /payload = \{ "name": "it's a longer name" \}[\s\S]*requests\.post\(url, json=payload, headers=headers\)/);
    assert.match(renderFetch(json)!, /body: JSON\.stringify\(\{name: 'it\\'s a longer name'\}\)/);

    const form = post({ kind: "form", fields: [{ name: "a", value: "1" }, { name: "a", value: "2" }] });
    assert.match(renderCurl(form)!, /--data-urlencode a=1 \\\n {2}--data-urlencode a=2$/);
    assert.match(renderFetch(form)!, /encodedParams\.append\('a', '1'\);\nencodedParams\.append\('a', '2'\);/);
    assert.match(renderPython(form)!, /payload = \{ "a": \["1", "2"\] \}/);

    const raw = post({ kind: "text", mediaType: "text/plain", text: "@notafile" });
    assert.match(renderCurl(raw)!, /--data-raw '@notafile'$/);
    // A short JSON body is one quoted argument.
    assert.match(renderCurl(post({ kind: "json", mediaType: "application/json", value: { a: "it's" } }))!, /--data '\{\n {2}"a": "it'\\''s"\n\}'$/);

    const multipart = post({ kind: "multipart", parts: [{ name: "file", kind: "file", file: "<file>" }, { name: "note", kind: "text", value: "hi" }] });
    assert.match(renderCurl(multipart)!, /--form 'file=@<file>;type=application\/octet-stream' \\\n {2}--form-string 'note=hi'$/);
    assert.match(renderFetch(multipart)!, /^import \{ readFile \} from 'node:fs\/promises';/);
    assert.match(renderPython(multipart)!, /files = \[\n {4}\("file", \("<file>", open\("<file>", "rb"\), "application\/octet-stream"\)\)\n\]\npayload = \{ "note": "hi" \}/);
  });

  test("a cookie travels as one Cookie header", () => {
    const request: SampleRequest = { ...get, cookies: [{ name: "session", value: [placeholder("session", true)] }] };
    assert.match(renderCurl(request)!, /--cookie 'session=<session>'$/);
    assert.match(renderPython(request)!, /headers = \{\n {4}"cookie": "session=<session>",/);
  });
});

describe("HTTP sample modules import nothing protocol- or page-specific", () => {
  for (const file of ["../src/_internal/api/http-sample.ts", "../src/_internal/api/http-sample-render.ts"]) {
    test(file, () => {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      const imports = [...source.matchAll(/^import[\s\S]*?from\s+"([^"]+)";/gm)].map((m) => m[1]);
      assert.ok(imports.every((specifier) => specifier === "./http-sample.js"), `unexpected imports: ${imports.join(", ")}`);
    });
  }
});

describe("sample URLs as WHATWG writes them", () => {
  const tools = { sampler: { sample: () => undefined } } as unknown as import("../src/_internal/api/samples.js").SampleTools;
  const samplesFor = async (server: string, extra: Record<string, unknown> = {}) => {
    const { buildOperationSamples } = await import("../src/_internal/api/samples.js");
    return buildOperationSamples(tools, { method: "get", path: "/x", params: [], auth: [], server, ...extra });
  };
  const curlUrl = async (server: string, extra: Record<string, unknown> = {}) =>
    (await samplesFor(server, extra)).find((s) => s.lang === "curl")!.source.split("\n")[1]!.replace(/^ {2}--url /, "").replace(/ \\$/, "");

  // The changes from the previous (url.parse-like) handling, each accepted.
  const changed: Array<[string, string]> = [
    ["https://API.Example.com:443/v1/", "https://api.example.com/v1/x"],
    ["http://127.1", "http://127.0.0.1/x"],
    ["http://[0:0:0:0:0:0:0:1]", "'http://[::1]/x'"],
    ["https://user:pass:two@X.TEST", "https://user:pass%3Atwo@x.test/x"],
    ["https://u:@x.test", "https://u@x.test/x"],
    ["https://u%FF@x.test", "https://u%FF@x.test/x"],
    ["https://x.test%2Eevil.test", "https://x.test.evil.test/x"],
    ["https://x.test;foo", "'https://x.test;foo/x'"],
    ["https://u@;foo", "'https://u@;foo/x'"],
    ['https://x".test', `'https://x".test/x'`],
    ["https://x.test/a/../b", "https://x.test/b/x"],
    ["https://x.test/?0=z&2=a&1=b", "'https://x.test/x?0=z&2=a&1=b'"],
    // The server's query as written: no byte decoded, re-encoded or replaced,
    // except brackets and braces (a cURL glob) and a `%` that starts no escape
    // (Python's requests would re-encode every other escape).
    ["https://x.test/?q=é%FF", "'https://x.test/x?q=%C3%A9%FF'"],
    ["https://x.test/?q=%E2%82%AC%ZZ", "'https://x.test/x?q=%E2%82%AC%25ZZ'"],
    ["https://x.test/?q=%2F&bad=%ZZ", "'https://x.test/x?q=%2F&bad=%25ZZ'"],
    ["https://x.test/a[1]/b{/", "https://x.test/a%5B1%5D/b%7B/x"],
    ["https://x.test/#section{", "'https://x.test/x#section%7B'"],
    ["http://[::1]:8080/v1", "'http://[::1]:8080/v1/x'"],
    ["https://x.test/?q=%6E%70%68%30%71%30%7A", "'https://x.test/x?q=%6E%70%68%30%71%30%7A'"],
    ["https://x.test/?q=%6E%70%68%30%71%30%7A&v={v}", "'https://x.test/x?q=%6E%70%68%30%71%30%7A&v=<v>'"],
    ["https://x.test/?q=a+b&flag&a=1;b=2&tags[]=1&f[a]=1", "'https://x.test/x?q=a+b&flag&a=1;b=2&tags%5B%5D=1&f%5Ba%5D=1'"],
    ["{scheme}://api.test", "'<base-url>/x'"],
    ["https://münich-{tenant}.example", "'<base-url>/x'"],
  ];
  // What stays as it was.
  const kept: Array<[string, string]> = [
    ["https://User:PaSS@EXAMPLE.com", "https://User:PaSS@example.com/x"],
    ["https://x.test/?q={var}", "'https://x.test/x?q=<var>'"],
    ["https://x.test/#a{var}", "'https://x.test/x#a<var>'"],
    ["https://x.test\\foo", "https://x.test/foo/x"],
    ["https://x.test\n/path", "https://x.test/path/x"],
    ['https://u"p:p@x.test', "https://u%22p:p@x.test/x"],
    ["https://münich.example", "https://xn--mnich-kva.example/x"],
    ["https://x.test:8\t080", "https://x.test:8080/x"],
    ["https://x.test/?q=%EF%BB%BFabc", "'https://x.test/x?q=%EF%BB%BFabc'"],
    ["https://x.test:", "https://x.test/x"],
    ["https://@x.test", "https://x.test/x"],
    ["https://{region}.api.test/v1", "'https://<region>.api.test/v1/x'"],
    ["https://api.test:{port}", "'<base-url>/x'"],
    ["/v1", "'<base-url>/v1/x'"],
  ];
  for (const [server, url] of [...changed, ...kept]) {
    test(JSON.stringify(server), async () => {
      assert.equal(await curlUrl(server), url);
      // The same URL in TypeScript and Python, each in its own string syntax.
      const plain = url.replace(/^'(.*)'$/, "$1");
      const samples = await samplesFor(server);
      assert.equal(samples.find((s) => s.lang === "typescript")!.source.split("\n")[0], `const url = '${plain.replaceAll("'", "\\'")}';`);
      assert.equal(samples.find((s) => s.lang === "python")!.source.split("\n")[2], `url = "${plain.replaceAll('"', '\\"')}"`);
    });
  }

  test("literal query text that spells a token stays text, beside a malformed byte", () => {
    const url = sampleUrl({
      url: [text("https://x.test/"), placeholder("id"), text("/../x?q=%6e%62%70%68%30%71%30%7a&bad=%FF")],
      query: [],
    });
    assert.deepEqual(url, [{ text: "https://x.test/x?q=%6e%62%70%68%30%71%30%7a&bad=%FF" }]);
  });

  test("a full-width host that IDNA maps onto a token stays text", async () => {
    const { buildOperationSamples } = await import("../src/_internal/api/samples.js");
    const out = buildOperationSamples(tools, { method: "get", path: "/{id}/../x", params: [], auth: [], server: "https://\uff4e\uff42\uff50\uff48\uff10\uff51\uff10\uff5a.example" });
    assert.match(out.find((s) => s.lang === "curl")!.source, /--url https:\/\/nbph0q0z\.example\/x/);
  });

  test("host text that the parser normalises onto a token stays text", async () => {
    const { buildOperationSamples } = await import("../src/_internal/api/samples.js");
    const params = [{ name: "id", in: "path", required: true }];
    for (const server of ["https://%EF%BD%8E%EF%BD%82%EF%BD%90%EF%BD%88%EF%BC%90%EF%BD%91%EF%BC%90%EF%BD%9A.example", "https://nb\u00adph0q0z.example"]) {
      const out = buildOperationSamples(tools, { method: "get", path: "/{id}/../x", params, auth: [], server });
      for (const sample of out) assert.match(sample.source, /https:\/\/nbph0q0z\.example\/x/, `${server} ${sample.lang}`);
    }
  });

  test("an encoded brace in a host is text, not a placeholder (WHATWG decodes it)", async () => {
    assert.equal(await curlUrl("https://a%7Bb%7D.example"), "'https://a{b}.example/x'");
  });

  test("a placeholder in a Unicode host label, percent-encoded or after a backslash", async () => {
    assert.equal(await curlUrl("https://m%C3%BCnich-{tenant}.example"), "'<base-url>/x'");
    assert.equal(await curlUrl("https://x.test\\m\u00fcnich-{tenant}"), "'https://x.test/m%C3%BCnich-<tenant>/x'");
  });

  test("a relative server keeps its path, query and fragment after <base-url>", async () => {
    const url = await curlUrl("/v1?fixed=1#section", { params: [{ name: "field", in: "query", required: true, example: "a b" }] });
    assert.equal(url, "'<base-url>/v1/x?fixed=1&field=a%20b#section'");
  });

  test("query fields follow the server's query in spec order; the server keeps a name it has", async () => {
    const params = [
      { name: "2", in: "query", required: true, example: "b" },
      { name: "1", in: "query", required: true, example: "a" },
      { name: "fixed", in: "query", required: true, example: "mine" },
    ];
    assert.equal(await curlUrl("https://x.test/?fixed=1", { params }), "'https://x.test/x?fixed=1&2=b&1=a'");
  });

  test("the same URL in every language, placeholders and all", async () => {
    const samples = await samplesFor("https://{region}.api.test/?q={v}");
    assert.match(samples.find((s) => s.lang === "typescript")!.source, /const url = 'https:\/\/<region>\.api\.test\/x\?q=<v>';/);
    assert.match(samples.find((s) => s.lang === "python")!.source, /url = "https:\/\/<region>\.api\.test\/x\?q=<v>"/);
  });

  test("a method with an apostrophe stays valid TypeScript and Python", async () => {
    const { buildOperationSamples } = await import("../src/_internal/api/samples.js");
    const out = buildOperationSamples(tools, { method: "FOO'BAR", path: "/x", params: [], auth: [], server: "https://x.test" });
    assert.match(out.find((s) => s.lang === "typescript")!.source, /method: 'FOO\\'BAR'/);
    assert.match(out.find((s) => s.lang === "python")!.source, /requests\.request\("FOO'BAR", url\)/);
  });

  test("a query parameter named __proto__ is sent (the previous renderer dropped it)", async () => {
    const url = await curlUrl("https://x.test", { params: [{ name: "__proto__", in: "query", required: true, example: "1" }] });
    assert.equal(url, "'https://x.test/x?__proto__=1'");
  });
});

describe("the options object wraps by its whole line", () => {
  // `const options = {method: 'GET', headers: {'X-A': '…'}};` with the value padded to a given line length.
  const lineOf = (width: number) => {
    const fixed = "const options = {method: 'GET', headers: {'X-A': ''}};".length;
    const request: SampleRequest = { method: "GET", url: [text("https://x.test/")], query: [], headers: [{ name: "X-A", value: [text("a".repeat(width - fixed))] }], cookies: [] };
    return renderFetch(request)!.split("\n")[1]!;
  };
  test("79 and 80 characters stay on one line; 81 wraps", () => {
    assert.equal(lineOf(79).length, 79);
    assert.equal(lineOf(80).length, 80);
    assert.equal(lineOf(81), "const options = {");
  });

  const post = (body: SampleRequest["body"], headers: SampleRequest["headers"] = []): SampleRequest =>
    ({ method: "POST", url: [text("https://x.test/")], query: [], headers, cookies: [], body });
  test("bodies are measured as written", () => {
    assert.match(renderFetch(post({ kind: "json", mediaType: "application/json", value: { a: 1 } }))!, /^const options = \{method: 'POST', body: JSON\.stringify\(\{a: 1\}\)\};$/m);
    assert.match(renderFetch(post({ kind: "text", mediaType: "text/plain", text: "it's" }))!, /^const options = \{method: 'POST', body: 'it\\'s'\};$/m);
    assert.match(renderFetch(post({ kind: "form", fields: [{ name: "a", value: "1" }] }))!, /^const options = \{method: 'POST', body: encodedParams\};$/m);
    assert.match(renderFetch(post({ kind: "encodedForm", text: "a=1" }))!, /^const options = \{method: 'POST', body: 'a=1'\};$/m);
    // A body that can't go on one line takes its container with it.
    const long = { name: "x".repeat(90) };
    assert.match(renderFetch(post({ kind: "json", mediaType: "application/json", value: long }))!, /^const options = \{\n {2}method: 'POST',\n {2}body: JSON\.stringify\(\{\n/m);
    assert.match(renderFetch(post({ kind: "text", mediaType: "text/plain", text: "line one\nline two" }))!, /body: 'line one\\nline two'/);
  });

  test("header names and values are the same strings once the sample runs", () => {
    const headersOf = (request: SampleRequest) => {
      const options = /^const options = (.*?);$/ms.exec(renderFetch(request)!)![1]!;
      return (new Function(`return ${options};`)() as { headers: Record<string, string> }).headers;
    };
    const values = ['{"path": "/caf\\u00e9.txt"}', '{"title": "say \\"hi\\""}', "C:\\Users\\docs\\", "a\\'b", "it's", "line one\nline two\r", "${x}", "a\u2028b\u2029c\u0007"];
    for (const value of values) {
      assert.deepEqual(Object.entries(headersOf(post(undefined, [{ name: `X-Arg ${value}`, value: [text(value)] }]))), [[`X-Arg ${value}`, value]]);
    }
    // Split around a placeholder, and in the cookie the sample merges.
    const split = headersOf(post(undefined, [{ name: "X-Arg", value: [text("C:\\"), placeholder("dir"), text("\\x")] }]));
    assert.equal(split["X-Arg"], "C:\\<dir>\\x");
    const cookie = headersOf({ ...post(undefined, [{ name: "Cookie", value: [text("a=\\1")] }]), cookies: [{ name: "sid", value: [placeholder("sid", true)] }] });
    assert.equal(cookie.cookie, "a=\\1; sid=<sid>");
    // `__proto__` is a header like any other.
    assert.deepEqual(Object.entries(headersOf(post(undefined, [{ name: "__proto__", value: [text("v")] }]))), [["__proto__", "v"]]);
    const long = "v".repeat(90);
    assert.deepEqual(Object.entries(headersOf(post(undefined, [{ name: "__proto__", value: [text(long)] }]))), [["__proto__", long]]);
  });
});

describe("Python headers", () => {
  const request = (headers: SampleRequest["headers"], cookies: SampleRequest["cookies"]): SampleRequest =>
    ({ method: "GET", url: [text("https://x.test/")], query: [], headers, cookies });
  test("a Cookie header and auth cookies are one entry, the header's pairs first", () => {
    const out = renderPython(request([{ name: "Cookie", value: [text("a=1")] }], [{ name: "sid", value: [placeholder("sid", true)] }]))!;
    assert.match(out, /headers = \{"cookie": "a=1; sid=<sid>"\}/);
    const lower = renderPython(request([{ name: "cookie", value: [text("a=1")] }, { name: "X-A", value: [text("b")] }], [{ name: "sid", value: [placeholder("sid", true)] }]))!;
    assert.match(lower, /"cookie": "a=1; sid=<sid>",\n {4}"X-A": "b"/);
  });
  test("a cookie name in both keeps both pairs", () => {
    const out = renderPython(request([{ name: "Cookie", value: [text("sid=mine")] }], [{ name: "sid", value: [placeholder("sid", true)] }]))!;
    assert.match(out, /"cookie": "sid=mine; sid=<sid>"/);
  });
  test("header names are escaped like values", () => {
    const out = renderPython(request([{ name: 'X-"Quoted"', value: [text("v")] }], []))!;
    assert.match(out, /headers = \{"X-\\"Quoted\\"": "v"\}/);
  });
});

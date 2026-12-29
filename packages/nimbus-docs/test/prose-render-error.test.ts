import assert from "node:assert/strict";
import { test } from "node:test";

import { proseRenderError } from "../src/_internal/prose-render-error.js";

const entry = { collection: "docs", id: "guides/setup" };

// Astro recovers from this error only when it catches it unwrapped: it reads
// `code` from the error itself.
test("returns Astro's pruned-entry error as it is", () => {
  const pruned = Object.assign(new Error("Pruned content entry: src/content/docs/guides/setup.mdx"), {
    code: "ASTRO_PRUNED_CONTENT_ENTRY",
    entryPath: "src/content/docs/guides/setup.mdx",
  });
  assert.equal(proseRenderError(entry, pruned), pruned);
});

test("wraps any other error and names the entry", () => {
  const cause = Object.assign(new Error("Unexpected token"), { code: "MDX_ERROR" });
  const error = proseRenderError(entry, cause);
  assert.ok(error instanceof Error);
  assert.equal(error.message, 'nimbus-docs: failed to render prose entry "docs:guides/setup".');
  assert.equal(error.cause, cause);
});

test("wraps a thrown value that is not an Error", () => {
  const error = proseRenderError(entry, "boom");
  assert.ok(error instanceof Error);
  assert.equal(error.cause, "boom");
});

// The published files a page's runtime loads must stay clear of the
// integration, whose build-only dependencies would load with every page.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const dist = path.resolve(import.meta.dirname, "../dist");

/** Every file `entry` can load from the package, with the file that loads it. */
function reachable(entry: string): Map<string, string | undefined> {
  const found = new Map<string, string | undefined>([[path.join(dist, entry), undefined]]);
  for (const [file] of found) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(/(?:\bfrom\s*|^import\s*|\bimport\()"(\.[^"]+\.js)"/gm)) {
      const target = path.resolve(path.dirname(file), specifier!);
      if (existsSync(target) && !found.has(target)) found.set(target, file);
    }
  }
  return found;
}

for (const entry of ["runtime.js", "agent-endpoints.js", "live.js", "_internal/mounted-markdown-route.js", "_internal/mcp/route.js"]) {
  test(`${entry} doesn't load the integration`, { skip: !existsSync(dist) && "needs a build" }, () => {
    const found = reachable(entry);
    assert.ok(found.size > 5, "reads the entry's imports");
    const integration = path.join(dist, "index.js");
    assert.ok(!found.has(integration), `${path.basename(found.get(integration) ?? "")} imports index.js`);
  });
}

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { cfConfig, cfDate, cfNodeError, cloudflareProject } from "../src/_internal/cloudflare-project.js";
import { applyAdapterToConfig } from "../src/_internal/adapters.js";
import { selectUpgradeEntries, siteScope } from "../src/_internal/upgrades.js";
import { installAdapter } from "../src/cli/adapter.js";

test("cf requires a compatible Node before scaffolding and caps dates offline", () => {
  for (const version of ["22.23.3", "24.21.9", "25.0.0", "26.11.6"]) assert.ok(cfNodeError(version));
  for (const version of ["22.23.4", "24.22.0", "26.12.0"]) assert.equal(cfNodeError(version), undefined);
  assert.equal(cfDate(new Date("2026-01-01")), "2026-01-01");
  assert.equal(cfDate(new Date("2027-01-01"), "unknown"), "2026-10-09");
});

test("only unambiguous Wrangler sites see the optional upgrade", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "nimbus-provider-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const entry = (from = "0.20.2") => selectUpgradeEntries(from, "0.21.0", siteScope(cwd))
    .find(({ id }) => id === "cloudflare-cli");
  writeFileSync(join(cwd, "wrangler.config.ts"), "");
  assert.equal(entry(), undefined);
  writeFileSync(join(cwd, "wrangler.toml"), "");
  assert.equal(entry()?.mode, "optional");
  assert.equal(entry("0.21.0"), undefined);
  writeFileSync(join(cwd, "cloudflare.config.ts"), "");
  assert.equal(entry(), undefined);
  assert.match(cloudflareProject(cwd).warning!, /cloudflare.config.ts and wrangler.toml/);
  rmSync(join(cwd, "wrangler.toml"));
  assert.equal(entry(), undefined);
});

test("a static cf starter opts in once and refuses custom or ambiguous config", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "nimbus-provider-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const provider = join(cwd, "cloudflare.config.ts");
  const astro = join(cwd, "astro.config.ts");
  const source = readFileSync(new URL("../../nimbus-starter-source/astro.config.ts", import.meta.url), "utf8");
  const initial = applyAdapterToConfig(source, "cloudflare", { cf: "static", requestRendering: false });
  assert.equal(initial.status, "applied");
  writeFileSync(astro, initial.source);
  const declareCli = (cf: string) => writeFileSync(join(cwd, "package.json"), JSON.stringify({
    dependencies: { astro: "7.5.1", "@astrojs/cloudflare": "15.0.0" }, devDependencies: { cf },
  }));
  declareCli("1.1.0");
  const run = () => installAdapter("cloudflare", { cwd, installDeps: async () => assert.fail("unexpected install") });
  const config = cfConfig("example", false, "2026-10-09");
  writeFileSync(provider, config + "// keep\n");
  assert.equal((await run()).status, "error");
  assert.equal(readFileSync(provider, "utf8"), config + "// keep\n");
  writeFileSync(provider, config);
  writeFileSync(join(cwd, "wrangler.json"), "{}");
  assert.equal((await run()).status, "error");
  assert.equal(readFileSync(astro, "utf8"), initial.source);
  rmSync(join(cwd, "wrangler.json"));
  declareCli("1.0.0");
  const incompatible = await run();
  assert.equal(incompatible.status, "error");
  assert.match(incompatible.message, /Install cf@1\.1\.0/);
  assert.equal(readFileSync(provider, "utf8"), config);
  assert.equal(readFileSync(astro, "utf8"), initial.source);
  declareCli("1.1.0");
  assert.equal((await run()).status, "applied");
  const updated = readFileSync(astro, "utf8");
  assert.match(updated, /output: "server"/);
  assert.match(updated, /default: "request"/);
  assert.equal((await run()).status, "noop");
  assert.equal(readFileSync(astro, "utf8"), updated);
  assert.equal(readFileSync(provider, "utf8"), cfConfig("example", true, "2026-10-09"));
});

test("a failed cf install and interrupted Astro write can be retried", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "nimbus-retry-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const astro = join(cwd, "astro.config.ts");
  const pkg = join(cwd, "package.json");
  const source = readFileSync(new URL("../../nimbus-starter-source/astro.config.ts", import.meta.url), "utf8");
  writeFileSync(astro, source);
  writeFileSync(pkg, JSON.stringify({ dependencies: { astro: "7.5.1" }, devDependencies: {} }));
  const installed: string[] = [];
  let offline = true;
  const run = () => installAdapter("cloudflare", {
    cwd,
    installDeps: async (specs, _cwd, dev) => {
      if (dev && offline) return { ok: false };
      const data = JSON.parse(readFileSync(pkg, "utf8"));
      for (const spec of specs) {
        installed.push(spec);
        const at = spec.lastIndexOf("@");
        data[dev ? "devDependencies" : "dependencies"][spec.slice(0, at)] = spec.slice(at + 1);
      }
      writeFileSync(pkg, JSON.stringify(data));
      return { ok: true };
    },
  });
  assert.equal((await run()).status, "error");
  assert.equal(readFileSync(astro, "utf8"), source);
  offline = false;
  assert.equal((await run()).status, "applied");
  const wired = readFileSync(astro, "utf8");
  writeFileSync(astro, source);
  assert.equal((await run()).status, "applied");
  assert.equal(readFileSync(astro, "utf8"), wired);
  assert.deepEqual(installed, ["@astrojs/cloudflare@15.0.0", "cf@1.1.0"]);
});

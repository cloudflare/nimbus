#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { satisfies } from "semver";
import { parse as parseYaml } from "yaml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = join(ROOT, ".generated", "templates");
const SCAFFOLDER = join(
  ROOT,
  "packages",
  "create-nimbus-docs",
  "dist",
  "index.js",
);
const NIMBUS_PACKAGE = join(ROOT, "packages", "nimbus-docs", "package.json");
const REGISTRY_OUT = join(ROOT, "apps", "www", "public", "registry");
const REGISTRY_INDEX = join(
  ROOT,
  "packages",
  "nimbus-docs",
  "src",
  "cli",
  "_registry.generated.ts",
);
const REGISTRY_SERVER = join(
  ROOT,
  "apps",
  "www",
  "scripts",
  "serve-registry.mjs",
);
const API_REFERENCE_RECIPE = join(
  ROOT,
  "apps",
  "www",
  "registry",
  "features",
  "api-reference.md",
);
const OVERLAY = join(ROOT, "scripts", "fixtures", "api-reference");
// The recipe's previous shape: the Nimbus config in nimbus.config.ts, passed
// explicitly to apiCollection(options).
const LEGACY_OVERLAY = join(ROOT, "scripts", "fixtures", "api-reference-legacy");
const LEGACY_FILES = ["nimbus.config.ts", "astro.config.ts", "src/content.config.ts"];
const LOCK_TEMPLATE = join(OVERLAY, "pnpm-lock.yaml.template");
const SPEC = join(
  ROOT,
  "packages",
  "nimbus-docs",
  "test",
  "fixtures",
  "api",
  "smallco.yaml",
);
const EXPECTED = JSON.parse(
  await readFile(join(OVERLAY, "expected.json"), "utf8"),
);
const PREFIX = "[api-reference-check]";
const GLOBAL_TIMEOUT_MS = Number(
  process.env.NIMBUS_API_CHECK_TIMEOUT_MS ?? 45 * 60_000,
);
const DEFAULT_PHASE_TIMEOUT_MS = 10 * 60_000;
const PEERS = {
  "@scalar/openapi-parser": "0.28.12",
  "openapi-sampler": "1.7.4",
};
const PINNED_REGISTRY_PEERS = Object.entries(PEERS).map(
  ([name, version]) => `${name}@${version}`,
);
const TARBALL_INTEGRITY_PLACEHOLDER = "{{NIMBUS_TARBALL_INTEGRITY}}";
const NIMBUS_VERSION_PLACEHOLDER = "{{NIMBUS_VERSION}}";

const managedChildren = new Set();
const managedServers = new Set();
const managedBrowsers = new Set();
let activeCommand = null;
let abortReason = null;
let workRoot;
let packRoot;
let site;
let succeeded = false;
let shutdownPromise;
let timedOutGlobally = false;

class CheckError extends Error {}

function fail(message) {
  throw new CheckError(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function phase(message) {
  process.stdout.write(`${PREFIX} ${message}\n`);
}

function ok(message) {
  process.stdout.write(`${PREFIX} ok - ${message}\n`);
}

function commandText(bin, args) {
  return [bin, ...args]
    .map((part) => (/^[\w@./:=+-]+$/.test(part) ? part : JSON.stringify(part)))
    .join(" ");
}

function assertActive() {
  if (abortReason) fail(abortReason);
}

function killChild(child, signal = "SIGTERM") {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  try {
    if (process.platform !== "win32") process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    try {
      child.kill(signal);
    } catch {}
  }
}

function spawnManaged(bin, args, options = {}) {
  assertActive();
  const text = commandText(bin, args);
  const child = spawn(bin, args, {
    cwd: options.cwd ?? ROOT,
    env: { ...process.env, ...options.env },
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const record = { child, text, closed: null };
  record.closed = new Promise((resolveClosed) => {
    let settled = false;
    const settle = (result) => {
      if (settled) return;
      settled = true;
      managedChildren.delete(record);
      resolveClosed(result);
    };
    child.once("error", (error) => settle({ error }));
    child.once("close", (code, signal) => {
      settle({ code, signal });
    });
  });
  managedChildren.add(record);
  return record;
}

async function run(bin, args, options = {}) {
  const text = commandText(bin, args);
  activeCommand = `${text} (cwd: ${options.cwd ?? ROOT})`;
  const record = spawnManaged(bin, args, options);
  let stdout = "";
  let stderr = "";
  record.child.stdout.on("data", (chunk) => {
    const value = chunk.toString();
    stdout += value;
    process.stdout.write(value);
  });
  record.child.stderr.on("data", (chunk) => {
    const value = chunk.toString();
    stderr += value;
    process.stderr.write(value);
  });

  let timer;
  let timedOut = false;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PHASE_TIMEOUT_MS;
  timer = setTimeout(() => {
    timedOut = true;
    void stopRecord(record);
  }, timeoutMs);
  timer.unref?.();
  const result = await record.closed;
  clearTimeout(timer);
  if (timedOut) {
    fail(`command timed out after ${Math.round(timeoutMs / 1000)}s: ${text}`);
  }
  if (result.error) fail(`could not spawn ${text}: ${result.error.message}`);
  if (result.code !== 0) {
    fail(
      `command failed: ${text} (exit ${result.code ?? `signal ${result.signal}`})`,
    );
  }
  activeCommand = null;
  return { stdout, stderr };
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function registryHash(files) {
  const hash = createHash("sha256");
  for (const file of [...files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    hash.update(
      `${file.path.length}:${file.path}${file.content.length}:${file.content}`,
    );
  }
  return `sha256:${hash.digest("hex")}`;
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

function normalizeRoute(route) {
  const normalized = new URL(route, EXPECTED.site).pathname.replace(/\/$/, "");
  return normalized || "/";
}

function absoluteUrl(route) {
  return new URL(route, EXPECTED.site).href;
}

function extractApiMarkdownUrls(text) {
  return (text.match(/https?:\/\/[^\s<>()\[\]]+/g) ?? [])
    .map((value) => value.replace(/[.,;:]$/, ""))
    .filter((value) => {
      try {
        const url = new URL(value);
        return (
          url.pathname.startsWith("/api/") &&
          url.pathname.endsWith("/index.md")
        );
      } catch {
        return false;
      }
    })
    .sort();
}

function occurrences(haystack, needle) {
  return haystack.split(needle).length - 1;
}

function hasLinkTag(html, attributes) {
  return [...html.matchAll(/<link\b[^>]*>/g)].some(([tag]) =>
    Object.entries(attributes).every(([name, value]) =>
      tag.includes(`${name}="${value}"`),
    ),
  );
}

function sortedKeys(record) {
  return Object.keys(record ?? {}).sort();
}

function sortObject(value) {
  if (Array.isArray(value)) return value.map(sortObject);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, sortObject(entry)]),
  );
}

function sameJson(left, right) {
  return JSON.stringify(sortObject(left ?? {})) === JSON.stringify(sortObject(right ?? {}));
}

function packageMetadata(packageJson) {
  return {
    version: packageJson.version,
    engines: packageJson.engines,
    bin: packageJson.bin,
    dependencies: packageJson.dependencies,
    optionalDependencies: packageJson.optionalDependencies,
    peerDependencies: packageJson.peerDependencies,
    peerDependenciesMeta: packageJson.peerDependenciesMeta,
  };
}

function resolvedVersion(reference) {
  return /(?:^|@)([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)/.exec(
    String(reference ?? ""),
  )?.[1];
}

function resolvedRange(range) {
  const value = String(range);
  return value.startsWith("npm:") ? value.slice(value.lastIndexOf("@") + 1) : value;
}

function assertFrozenNimbusMetadata(lockText, nimbusPackage, consumerPackage) {
  const lock = parseYaml(lockText);
  const packageKey = "@cloudflare/nimbus-docs@file:vendor/nimbus-docs.tgz";
  const lockedPackage = lock.packages?.[packageKey];
  assert(lockedPackage, "consumer lock has no packed Nimbus package entry");
  assert(
    lockedPackage.version === nimbusPackage.version,
    "consumer lock has a stale Nimbus version",
  );
  assert(
    sameJson(lockedPackage.engines, nimbusPackage.engines),
    "consumer lock has stale Nimbus engines",
  );
  assert(
    lockedPackage.hasBin === Boolean(nimbusPackage.bin),
    "consumer lock has stale Nimbus bin metadata",
  );
  assert(
    sameJson(lockedPackage.peerDependencies, nimbusPackage.peerDependencies),
    "consumer lock has stale Nimbus peer dependencies",
  );
  assert(
    sameJson(
      lockedPackage.peerDependenciesMeta,
      nimbusPackage.peerDependenciesMeta,
    ),
    "consumer lock has stale Nimbus peer metadata",
  );

  const snapshotEntries = Object.entries(lock.snapshots ?? {}).filter(([key]) =>
    key.startsWith(`${packageKey}(`),
  );
  assert(
    snapshotEntries.length === 1,
    `consumer lock must have one packed Nimbus snapshot; found ${snapshotEntries.length}`,
  );
  const snapshot = snapshotEntries[0][1];
  const consumerDependencies = {
    ...consumerPackage.dependencies,
    ...consumerPackage.devDependencies,
  };
  const requiredPeers = Object.keys(nimbusPackage.peerDependencies ?? {}).filter(
    (name) => !nimbusPackage.peerDependenciesMeta?.[name]?.optional,
  );
  for (const name of requiredPeers) {
    assert(
      consumerDependencies[name],
      `generated consumer does not declare required Nimbus peer ${name}`,
    );
  }
  const optionalPeers = Object.keys(nimbusPackage.peerDependencies ?? {}).filter(
    (name) =>
      nimbusPackage.peerDependenciesMeta?.[name]?.optional &&
      consumerDependencies[name],
  );
  const expectedDependencies = [
    ...Object.keys(nimbusPackage.dependencies ?? {}),
    ...requiredPeers,
  ].sort();
  const expectedOptionalDependencies = [
    ...Object.keys(nimbusPackage.optionalDependencies ?? {}),
    ...optionalPeers,
  ].sort();
  assert(
    JSON.stringify(sortedKeys(snapshot.dependencies)) ===
      JSON.stringify(expectedDependencies),
    "consumer lock has a stale Nimbus dependency set",
  );
  assert(
    JSON.stringify(sortedKeys(snapshot.optionalDependencies)) ===
      JSON.stringify(expectedOptionalDependencies),
    "consumer lock has a stale Nimbus optional dependency set",
  );

  for (const field of ["dependencies", "optionalDependencies"]) {
    for (const [name, range] of Object.entries(nimbusPackage[field] ?? {})) {
      const reference = snapshot[field]?.[name];
      const version = resolvedVersion(reference);
      assert(
        version &&
          satisfies(version, resolvedRange(range), { includePrerelease: true }),
        `consumer lock resolves ${name} to ${reference}; expected ${range}`,
      );
    }
  }
  for (const [name, range] of Object.entries(
    nimbusPackage.peerDependencies ?? {},
  )) {
    if (!consumerDependencies[name]) continue;
    const optional = nimbusPackage.peerDependenciesMeta?.[name]?.optional;
    const field = optional ? "optionalDependencies" : "dependencies";
    const reference = snapshot[field]?.[name];
    const version = resolvedVersion(reference);
    assert(
      version &&
        satisfies(version, resolvedRange(range), { includePrerelease: true }),
      `consumer lock resolves peer ${name} to ${reference}; expected ${range}`,
    );
  }
}

async function startRegistry() {
  assertActive();
  activeCommand = `node ${REGISTRY_SERVER} (cwd: ${ROOT})`;
  const record = spawnManaged("node", [REGISTRY_SERVER], {
    cwd: ROOT,
    env: { PORT: "0" },
  });
  let output = "";
  record.child.stderr.on("data", (chunk) => {
    output += chunk.toString();
    process.stderr.write(chunk);
  });
  record.child.stdout.on("data", (chunk) => {
    output += chunk.toString();
    process.stdout.write(chunk);
  });

  const url = await new Promise((resolveUrl, reject) => {
    const deadline = setTimeout(
      () =>
        reject(
          new CheckError("registry server did not report its OS-assigned port"),
        ),
      15_000,
    );
    const inspect = () => {
      const match = output.match(/\[serve-registry\]\s+(https?:\/\/[^\s]+)/);
      if (!match) return;
      const parsed = new URL(match[1]);
      if (parsed.port === "0") {
        clearTimeout(deadline);
        reject(
          new CheckError(
            "registry server reported port 0 instead of server.address().port",
          ),
        );
        return;
      }
      clearTimeout(deadline);
      resolveUrl(parsed.href.replace(/\/$/, ""));
    };
    record.child.stdout.on("data", inspect);
    record.closed.then(({ code, signal, error }) => {
      clearTimeout(deadline);
      reject(
        new CheckError(
          error
            ? `registry server failed to spawn: ${error.message}`
            : `registry server exited before readiness (exit ${code ?? `signal ${signal}`})`,
        ),
      );
    });
    inspect();
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  let response;
  try {
    response = await fetch(`${url}/components/api-layout.json`, {
      signal: controller.signal,
    });
  } catch (error) {
    fail(`registry readiness request failed: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
  assert(
    response.ok,
    `registry readiness returned HTTP ${response.status} for api-layout`,
  );
  activeCommand = null;
  return { record, url };
}

async function stopRecord(record) {
  if (!record) return;
  killChild(record.child);
  const closed = await Promise.race([
    record.closed.then(() => true),
    new Promise((resolveWait) => setTimeout(() => resolveWait(false), 5_000)),
  ]);
  if (!closed) {
    killChild(record.child, "SIGKILL");
    await record.closed;
  }
}

async function closeServer(server) {
  if (!server.listening) {
    managedServers.delete(server);
    return;
  }
  await new Promise((resolveClose) => server.close(resolveClose));
  managedServers.delete(server);
}

async function shutdown() {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = Promise.race([
    Promise.allSettled([
      ...[...managedChildren].map((record) => stopRecord(record)),
      ...[...managedServers].map((server) => closeServer(server)),
      ...[...managedBrowsers].map((browser) => browser.close()),
    ]),
    new Promise((resolveWait) => setTimeout(resolveWait, 10_000)),
  ]).then(() => undefined);
  return shutdownPromise;
}

async function removeTemps() {
  for (const dir of [workRoot, packRoot]) {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

async function loadRegistryTree(rootSlug) {
  const ordered = [];
  const visited = new Set();
  async function visit(slug) {
    if (visited.has(slug)) return;
    visited.add(slug);
    const item = JSON.parse(
      await readFile(join(REGISTRY_OUT, "components", `${slug}.json`), "utf8"),
    );
    for (const dependency of item.registryDependencies) await visit(dependency);
    ordered.push(item);
  }
  await visit(rootSlug);
  return ordered;
}

async function assertNoSourceShortcut() {
  const uiDir = join(site, "src", "components", "ui");
  const apiDirs = (await readdir(uiDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("api-"))
    .map((entry) => entry.name);
  assert(
    apiDirs.length === 0,
    `empty scaffold already contains API UI: ${apiDirs.join(", ")}`,
  );
  assert(
    !(await exists(join(site, "src", "pages", "api"))),
    "empty scaffold already contains an API route",
  );

  const packageText = await readFile(join(site, "package.json"), "utf8");
  assert(
    !packageText.includes("workspace:"),
    "consumer package.json contains workspace: source shortcut",
  );
  assert(
    !packageText.includes("link:"),
    "consumer package.json contains link: source shortcut",
  );
  assert(
    packageText.includes(
      '"@cloudflare/nimbus-docs": "file:vendor/nimbus-docs.tgz"',
    ),
    "consumer does not point Nimbus at file:vendor/nimbus-docs.tgz",
  );
}

// Drop the config-derived, registry-npmjs `tarball:` field (pnpm
// format) so the frozen-lock invariant holds regardless of the runner's registry.
function normalizeLockForComparison(lock) {
  return lock.replace(
    /, tarball: https:\/\/registry\.npmjs\.org\/[^},]*\}/g,
    "}",
  );
}

function reportLockDiff(before, after, cap = 60) {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);
  const removed = beforeLines.filter((line) => !afterSet.has(line) && line.trim());
  const added = afterLines.filter((line) => !beforeSet.has(line) && line.trim());
  process.stderr.write(
    `${PREFIX} lock drift: ${removed.length} line(s) removed, ${added.length} added\n`,
  );
  for (const line of removed.slice(0, cap)) process.stderr.write(`  - ${line}\n`);
  if (removed.length > cap)
    process.stderr.write(`  … ${removed.length - cap} more removed\n`);
  for (const line of added.slice(0, cap)) process.stderr.write(`  + ${line}\n`);
  if (added.length > cap)
    process.stderr.write(`  … ${added.length - cap} more added\n`);
}

function configExport(source) {
  const marker = "export default defineConfig(";
  const start = source.indexOf(marker);
  assert(start >= 0, "Astro config has no default defineConfig export");
  return source.slice(start).trim();
}

function recipeFixtureBlock(recipe, path, language) {
  const marker = `<!-- api-reference-fixture:${path} -->`;
  assert(
    occurrences(recipe, marker) === 1,
    `API reference recipe must contain exactly one fixture marker for ${path}`,
  );
  const markerStart = recipe.indexOf(marker);
  const openingFence = `\n\`\`\`${language}\n`;
  const fenceStart = markerStart + marker.length;
  assert(
    recipe.startsWith(openingFence, fenceStart),
    `API reference fixture marker for ${path} must be immediately followed by a ${language} fence`,
  );
  const codeStart = fenceStart + openingFence.length;
  const closingFence = /\n```(?=\n|$)/g;
  closingFence.lastIndex = codeStart;
  const fenceEnd = closingFence.exec(recipe)?.index ?? -1;
  assert(
    fenceEnd >= 0,
    `API reference recipe has no standalone closing fence for ${path}`,
  );
  return recipe.slice(codeStart, fenceEnd);
}

async function assertRecipeFixtureParity() {
  const recipe = await readFile(API_REFERENCE_RECIPE, "utf8");
  for (const [path, language] of [
    ["src/pages/api/[...slug].astro", "astro"],
  ]) {
    const fixtureSource = await readFile(join(OVERLAY, path), "utf8");
    const fixture = fixtureSource.endsWith("\n")
      ? fixtureSource.slice(0, -1)
      : fixtureSource;
    assert(
      recipeFixtureBlock(recipe, path, language) === fixture,
      `${path} drifted from its marked block in apps/www/registry/features/api-reference.md`,
    );
  }
  // The scaffolder writes the same route for \`--api\` and \`--template api\`.
  const scaffolded = join(ROOT, "packages", "nimbus-starter-source", "parts", "api", "src", "pages", "api", "[...slug].astro");
  assert(
    (await readFile(scaffolded, "utf8")) === (await readFile(join(OVERLAY, "src/pages/api/[...slug].astro"), "utf8")),
    "the starter's API part route drifted from the api-reference recipe's route",
  );
}

async function applyOverlay() {
  const generatedAstroConfig = await readFile(join(site, "astro.config.ts"), "utf8");
  const overlayAstroConfig = await readFile(join(OVERLAY, "astro.config.ts"), "utf8");
  assert(
    configExport(generatedAstroConfig) === configExport(overlayAstroConfig),
    "API overlay astro.config.ts drifted from the generated starter config",
  );
  const files = [
    "astro.config.ts",
    "src/content.config.ts",
    "src/pages/api/[...slug].astro",
  ];
  for (const file of files) {
    const target = join(site, file);
    await mkdir(dirname(target), { recursive: true });
    await cp(join(OVERLAY, file), target);
  }
  await forceTrailingSlash(join(site, "astro.config.ts"));
  // Two endpoints a part, so the small spec builds the home's later parts.
  const homeSize = join(site, "src", "components", "ui", "api-layout", "home.ts");
  const homeSource = await readFile(homeSize, "utf8");
  assert(homeSource.includes("API_HOME_CHUNK_SIZE = 150"), "api-layout/home.ts no longer sets API_HOME_CHUNK_SIZE = 150");
  await writeFile(homeSize, homeSource.replace("API_HOME_CHUNK_SIZE = 150", "API_HOME_CHUNK_SIZE = 2"));
  await mkdir(join(site, "src", "api"), { recursive: true });
  await cp(SPEC, join(site, "src", "api", "smallco.yaml"));
  await writeFile(
    join(site, "src", "content", "docs", "guide.mdx"),
    "---\ntitle: Guide\n---\n\n# Guide\n\n[Create a charge](api.ref:api:create)\n",
  );
  await writeFile(
    join(site, "src", "content", "docs", "reference.md"),
    "---\ntitle: Reference\n---\n\n# Reference\n\n[List charges](<api.ref:api:list>)\n",
  );
}

// The recipe keeps the Nimbus config inline, so `nimbus-docs check` evaluates
// it statically and pairs the `api` entry with its `apiCollection()` key.
async function assertStaticCheck() {
  const { stdout } = await run(
    "pnpm",
    ["exec", "nimbus-docs", "check", "--env", "--structure", "--json"],
    { cwd: site },
  );
  const report = JSON.parse(stdout);
  const notes = report.scopes.flatMap((scope) => scope.notes.map((note) => note.code));
  for (const code of ["nimbus/config-not-evaluated", "nimbus/config-unresolved"]) {
    assert(!notes.includes(code), `nimbus-docs check reported ${code} on the recipe's config`);
  }
  const apiFindings = report.findings.filter((finding) =>
    finding.code.startsWith("nimbus/api-collection-"),
  );
  assert(
    apiFindings.length === 0,
    `nimbus-docs check reported API collection mismatches: ${apiFindings.map((finding) => finding.message).join("; ")}`,
  );
}

async function forceTrailingSlash(astroConfigPath) {
  const astroConfig = await readFile(astroConfigPath, "utf8");
  const configMarker = "export default defineConfig({";
  assert(
    occurrences(astroConfig, configMarker) === 1,
    "generated astro.config.ts has an unexpected defineConfig export",
  );
  assert(
    !/^\s*trailingSlash\s*:/m.test(astroConfig),
    "generated astro.config.ts already defines trailingSlash",
  );
  await writeFile(
    astroConfigPath,
    astroConfig.replace(
      configMarker,
      'export default defineConfig({\n  trailingSlash: "always",',
    ),
  );
}

// Sites set up by the previous recipe keep building unchanged: swap in the
// legacy overlay, typecheck, rebuild, and compare byte for byte with the
// current recipe's output, then restore the current shape.
//
// The legacy build runs in a tree without earlier outputs, like the first
// build: Tailwind scans every file that isn't gitignored for class names, and
// only `dist/` is, so `dist-base*` HTML would otherwise change the CSS.
async function assertLegacyShapeOutput() {
  phase("typechecking and building the previous nimbus.config.ts shape");
  const legacyAstroConfig = await readFile(join(LEGACY_OVERLAY, "astro.config.ts"), "utf8");
  const overlayAstroConfig = await readFile(join(OVERLAY, "astro.config.ts"), "utf8");
  assert(
    configExport(legacyAstroConfig) === configExport(overlayAstroConfig),
    "legacy API overlay astro.config.ts drifted from the current overlay's Astro config",
  );
  const current = new Map();
  for (const file of ["astro.config.ts", "src/content.config.ts"]) {
    current.set(file, await readFile(join(site, file), "utf8"));
  }
  const held = join(workRoot, "held-outputs");
  const outputDirs = (await readdir(site, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("dist"))
    .map((entry) => entry.name);
  await mkdir(held, { recursive: true });
  for (const dir of outputDirs) await rename(join(site, dir), join(held, dir));
  const legacyDist = join(workRoot, "dist-legacy");
  for (const file of LEGACY_FILES) await cp(join(LEGACY_OVERLAY, file), join(site, file));
  await forceTrailingSlash(join(site, "astro.config.ts"));
  try {
    await run("pnpm", ["typecheck"], { cwd: site, timeoutMs: 15 * 60_000 });
    await run("pnpm", ["build"], { cwd: site, timeoutMs: 15 * 60_000 });
    await rename(join(site, "dist"), legacyDist);
  } finally {
    for (const [file, source] of current) await writeFile(join(site, file), source);
    await rm(join(site, "nimbus.config.ts"), { force: true });
    await rm(join(site, "dist"), { recursive: true, force: true });
    for (const dir of outputDirs) await rename(join(held, dir), join(site, dir));
  }

  // Pagefind names some index files by content hash in a way that isn't stable
  // across rebuilds, so its directory is compared by file count; its API routes
  // are asserted on the current build.
  const outputs = async (dir) =>
    new Map(
      await Promise.all(
        (await walk(dir)).map(async (file) => [
          relative(dir, file).split(sep).join("/"),
          await readFile(file),
        ]),
      ),
    );
  const [currentFiles, legacyFiles] = await Promise.all([
    outputs(join(site, "dist")),
    outputs(legacyDist),
  ]);
  const pagefind = (files) => [...files.keys()].filter((file) => file.startsWith("pagefind/"));
  assert(
    pagefind(currentFiles).length === pagefind(legacyFiles).length,
    "legacy shape produced a different number of Pagefind files",
  );
  const compared = [...currentFiles.keys()].filter((file) => !file.startsWith("pagefind/"));
  const legacyCompared = [...legacyFiles.keys()].filter((file) => !file.startsWith("pagefind/"));
  const missing = compared.filter((file) => !legacyFiles.has(file));
  const extra = legacyCompared.filter((file) => !currentFiles.has(file));
  const differing = compared.filter(
    (file) => legacyFiles.has(file) && !currentFiles.get(file).equals(legacyFiles.get(file)),
  );
  assert(
    missing.length === 0 && extra.length === 0 && differing.length === 0,
    `legacy shape output differs from the current recipe: missing ${missing.slice(0, 5).join(", ") || "none"}; extra ${extra.slice(0, 5).join(", ") || "none"}; differing ${differing.slice(0, 5).join(", ") || "none"}`,
  );
  ok(`previous nimbus.config.ts shape builds ${compared.length} identical files`);
}

async function assertProvenance(registryItems, registryUrl, initialNimbus) {
  const record = JSON.parse(await readFile(join(site, "nimbus.json"), "utf8"));
  const initialSlugs = new Set(
    (initialNimbus.components ?? []).map((item) => item.slug),
  );
  const added = (record.components ?? []).filter(
    (item) => !initialSlugs.has(item.slug),
  );
  const expectedAdded = [];
  for (const item of registryItems) {
    const conflicts = await Promise.all(
      item.files.map((file) => exists(join(site, "src", file.path))),
    );
    // This runs after add, so use the scaffold's conflicts captured on each item before it.
    if (!item.hadConflict) expectedAdded.push(item);
    assert(
      conflicts.every(Boolean),
      `registry item ${item.name} is missing an installed file`,
    );
  }
  assert(
    JSON.stringify(added.map((item) => item.slug).sort()) ===
      JSON.stringify(expectedAdded.map((item) => item.name).sort()),
    `nimbus.json added slugs differ: got ${added.map((item) => item.slug).join(", ")}`,
  );
  for (const item of expectedAdded) {
    const provenance = added.find((entry) => entry.slug === item.name);
    assert(
      provenance.source === registryUrl,
      `${item.name} provenance source is not ${registryUrl}`,
    );
    assert(
      provenance.version === item.version,
      `${item.name} provenance version does not match registry`,
    );
    assert(
      provenance.hash === registryHash(item.files),
      `${item.name} provenance hash does not match payload`,
    );
    const expectedFiles = item.files.map((file) => `src/${file.path}`).sort();
    assert(
      JSON.stringify([...provenance.files].sort()) ===
        JSON.stringify(expectedFiles),
      `${item.name} provenance paths do not match its registry payload`,
    );
  }
}

async function startStaticServer(dist) {
  const mime = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".wasm": "application/wasm",
  };
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(
        new URL(request.url ?? "/", "http://localhost").pathname,
      );
      const relativePath = pathname.replace(/^\/+/, "");
      let file = resolve(dist, relativePath || "index.html");
      if (
        !file.startsWith(`${dist}${sep}`) &&
        file !== join(dist, "index.html")
      ) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      if (await exists(file)) {
        const info = await stat(file);
        if (info.isDirectory()) file = join(file, "index.html");
      } else if (!extname(file)) {
        file = join(file, "index.html");
      }
      if (!(await exists(file))) {
        response
          .writeHead(404, { "content-type": "text/plain" })
          .end("Not found");
        return;
      }
      response.writeHead(200, {
        "content-type": mime[extname(file)] ?? "application/octet-stream",
      });
      response.end(await readFile(file));
    } catch (error) {
      response.writeHead(500).end(error.message);
    }
  });
  managedServers.add(server);
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  assert(
    address && typeof address === "object",
    "static server did not obtain a port",
  );
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function assertArtifactsAndSmoke(dist) {
  const expectedRoutes = EXPECTED.pages.map((page) => page.route).sort();
  const apiFiles = await walk(join(dist, "api"));
  const isHomePart = (route) => /^\/api\/index\/\d+$/.test(route);
  const allHtmlRoutes = apiFiles
    .filter((file) => file.endsWith(`${sep}index.html`))
    .map((file) =>
      normalizeRoute(`/${relative(dist, dirname(file)).split(sep).join("/")}`),
    )
    .sort();
  const htmlRoutes = allHtmlRoutes.filter((route) => !isHomePart(route));
  const markdownRoutes = apiFiles
    .filter((file) => file.endsWith(`${sep}index.md`))
    .map((file) =>
      normalizeRoute(`/${relative(dist, dirname(file)).split(sep).join("/")}`),
    )
    .sort();
  assert(
    JSON.stringify(htmlRoutes) === JSON.stringify(expectedRoutes),
    "complete API HTML route set differs from expected.json",
  );
  assert(
    JSON.stringify(markdownRoutes) === JSON.stringify(expectedRoutes),
    "complete API Markdown route set differs from expected.json",
  );

  for (const required of [
    "api/index.html",
    "api/index.md",
    "api/llms.txt",
    "llms.txt",
    "llms-full.txt",
    "nimbus-api/coordinates.json",
  ]) {
    assert(
      await exists(join(dist, required)),
      `missing emitted artifact dist/${required}`,
    );
  }
  assert(
    await exists(join(dist, "pagefind", "pagefind.js")),
    "missing Pagefind browser index",
  );

  const operationHtml = await readFile(
    join(dist, "api", "charges", "create", "index.html"),
    "utf8",
  );
  const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
  const overviewTitle = titleOf(
    await readFile(join(dist, "api", "index.html"), "utf8"),
  );
  assert(
    overviewTitle && !overviewTitle.includes(" · API |"),
    "the API overview title must not append \" · API\"",
  );
  assert(
    titleOf(operationHtml)?.includes(" · API |"),
    "API leaf page titles must end with \" · API\"",
  );
  // The home's later parts: pages of their own under the API route, linked in
  // order from the home, kept out of search and the sitemap.
  const homeParts = allHtmlRoutes.filter(isHomePart);
  assert(homeParts.includes("/api/index/2"), "the API home built no later parts");
  const homeHtml = await readFile(join(dist, "api", "index.html"), "utf8");
  assert(homeHtml.includes('href="/api/index/2/"'), "the API home doesn't link its second part");
  for (const route of homeParts) {
    const html = await readFile(join(dist, route.slice(1), "index.html"), "utf8");
    assert(html.includes('<meta name="robots" content="noindex"'), `${route} is not noindex`);
    assert(html.includes("data-api-home-chunk"), `${route} has no list for the home to fetch`);
    assert(!html.includes("data-pagefind-body"), `${route} is in the search index`);
    const next = `/api/index/${Number(route.split("/").at(-1)) + 1}`;
    assert(
      html.includes(`href="${next}/"`) === homeParts.includes(next),
      `${route} doesn't link the next part, or links one that doesn't exist`,
    );
  }
  const sitemaps = (await walk(dist)).filter((file) => /sitemap-\d+\.xml$/.test(file));
  for (const file of sitemaps)
    assert(!(await readFile(file, "utf8")).includes("/api/index/"), "a later part of the API home is in the sitemap");

  // The API home lists every endpoint, name first, and its filter reads the
  // version's page list. An unversioned API shows no version picker.
  const overviewHtml = homeHtml;
  const listed = [overviewHtml, ...(await Promise.all(homeParts.map((route) => readFile(join(dist, route.slice(1), "index.html"), "utf8"))))];
  assert(
    overviewHtml.includes("data-api-home-chunk") &&
      listed.some((html) => html.includes('href="/api/charges/create/"')),
    "the API home does not list its endpoints",
  );
  const filterSrc = /data-filter-src="([^"]+)"/.exec(overviewHtml)?.[1];
  assert(filterSrc?.startsWith("/_nimbus/pages/"), "the API home's filter has no page list");
  const homeRows = JSON.parse(await readFile(join(dist, filterSrc.slice(1)), "utf8"));
  assert(
    Array.isArray(homeRows) &&
      homeRows.some((row) => row.method === "POST" && row.url === "/api/charges/create/"),
    "the API home's filter list is missing an endpoint",
  );
  assert(
    !operationHtml.includes('data-slot="version-switcher"'),
    "an unversioned API must not show a version picker",
  );
  const apiNav = /<nav[^>]*data-nb-api-nav[^>]*>([\s\S]*?)<\/nav>/.exec(
    operationHtml,
  )?.[1];
  assert(apiNav, "operation page has no API navigation");
  for (const href of ["/api/tags/charges/", "/api/charges/create/"]) {
    assert(
      apiNav.includes(`href="${href}"`),
      `API navigation is missing canonical href ${href}`,
    );
  }

  const operationMarkdown = await readFile(
    join(dist, "api", "charges", "create", "index.md"),
    "utf8",
  );
  for (const token of [
    "Create a charge",
    "POST",
    "/charges",
    "Request",
    "Response",
    "create.amount",
  ]) {
    assert(
      operationMarkdown.includes(token),
      `operation Markdown is missing ${JSON.stringify(token)}`,
    );
  }

  const rootIndex = await readFile(join(dist, "llms.txt"), "utf8");
  const apiLlmsUrl = absoluteUrl("/api/llms.txt");
  assert(
    occurrences(rootIndex, apiLlmsUrl) === 1,
    "root llms.txt must link /api/llms.txt exactly once",
  );
  // The API's section index nests: /api/llms.txt links each sub-folder's
  // own llms.txt. Every page appears once across them, every nested index is
  // linked once from its parent.
  const apiIndexFiles = (await readdir(join(dist, "api"), { recursive: true }))
    .filter((file) => file === "llms.txt" || file.endsWith(`${sep}llms.txt`))
    .sort();
  const apiIndexTexts = await Promise.all(
    apiIndexFiles.map((file) => readFile(join(dist, "api", file), "utf8")),
  );
  const apiIndex = apiIndexTexts.join("\n");
  assert(apiIndexFiles.includes("llms.txt"), "api/llms.txt is missing");
  for (const file of apiIndexFiles.filter((file) => file !== "llms.txt")) {
    const nestedUrl = absoluteUrl(`/api/${file.split(sep).join("/")}`);
    assert(
      occurrences(apiIndex, nestedUrl) === 1,
      `the API's section indexes must link ${nestedUrl} exactly once`,
    );
  }
  const llmsFull = await readFile(join(dist, "llms-full.txt"), "utf8");
  const expectedMarkdownUrls = expectedRoutes
    .map((route) => absoluteUrl(`${route}/index.md`))
    .sort();
  for (const route of expectedRoutes) {
    const markdownUrl = absoluteUrl(`${route}/index.md`);
    assert(
      occurrences(apiIndex, markdownUrl) === 1,
      `the API's section indexes must contain ${markdownUrl} exactly once`,
    );
    assert(
      occurrences(llmsFull, markdownUrl) === 1,
      `llms-full.txt must contain ${markdownUrl} exactly once`,
    );
  }
  assert(
    JSON.stringify(extractApiMarkdownUrls(apiIndex)) ===
      JSON.stringify(expectedMarkdownUrls),
    "the API's section indexes' Markdown URL set differs from expected.json",
  );
  assert(
    JSON.stringify(extractApiMarkdownUrls(llmsFull)) ===
      JSON.stringify(expectedMarkdownUrls),
    "llms-full.txt API Markdown URL set differs from expected.json",
  );

  const manifest = JSON.parse(
    await readFile(join(dist, "nimbus-api", "coordinates.json"), "utf8"),
  );
  assert(manifest.version === 3, "coordinate index version is not 3");
  // The index names each version's file and where its pages are served; the
  // file lists each page's slug, its own coordinate and the ones under it.
  const api = manifest.collections?.api;
  const published = api?.versions?.find(({ version }) => version === api.defaultVersion);
  assert(published, "coordinate index lists no default api version");
  const document = JSON.parse(
    await readFile(join(dist, "nimbus-api", ...published.file.split("/")), "utf8"),
  );
  assert(document.version === 3 && Array.isArray(document.pages), "the api version's coordinate file has no pages");
  const urlOf = (slug, coordinate, marker) =>
    ((slug === "" ? published.path : `${published.path}/${slug}`) || "/") + published.query +
    (marker === null ? "" : "#" + (marker === 0 ? coordinate : marker));
  const entries = Object.fromEntries([
    ...document.pages.flatMap(([slug, coordinate, fields]) => [
      [coordinate, { url: urlOf(slug, coordinate, null) }],
      ...Object.entries(fields).map(([suffix, marker]) => [
        coordinate + suffix,
        { url: urlOf(slug, coordinate + suffix, marker) },
      ]),
    ]),
    ...Object.entries(document.other ?? {}).map(([coordinate, [slug, marker]]) => [
      coordinate,
      { url: urlOf(slug, coordinate, marker) },
    ]),
  ]);
  assert(
    entries && typeof entries === "object",
    "coordinate manifest has no api collection",
  );
  for (const page of EXPECTED.pages) {
    assert(
      normalizeRoute(entries[page.coordinate]?.url ?? "") === page.route,
      `coordinate ${page.coordinate} does not resolve to ${page.route}`,
    );
  }
  for (const [coordinate, entry] of Object.entries(entries)) {
    if (!entry.url) continue;
    const [route] = entry.url.split("#");
    assert(
      expectedRoutes.includes(normalizeRoute(route)),
      `coordinate ${coordinate} resolves to missing HTML route ${route}`,
    );
  }
  for (const field of EXPECTED.fields) {
    assert(
      entries[field.coordinate]?.url === `${field.route}#${field.anchor}`,
      `field coordinate ${field.coordinate} has an unexpected URL`,
    );
  }

  const { chromium } = await import("@playwright/test");
  const staticSite = await startStaticServer(dist);
  let browser;
  let context;
  const browserErrors = [];

  try {
    assertActive();
    browser = await chromium.launch({ headless: true });
    managedBrowsers.add(browser);
    context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      browserErrors.push(`pageerror: ${error.message}`),
    );
    page.on("console", (message) => {
      if (message.type() === "error")
        browserErrors.push(`console: ${message.text()}`);
    });

    for (const expectedPage of EXPECTED.pages) {
      await page.goto(`${staticSite.origin}${expectedPage.route}`, {
        waitUntil: "networkidle",
      });
      const metadata = await page.evaluate(() => ({
        canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map(
          (node) => node.href,
        ),
        markdown: [
          ...document.querySelectorAll(
            'link[rel="alternate"][type="text/markdown"]',
          ),
        ].map((node) => node.href),
        indexed: document.querySelectorAll("[data-pagefind-body]").length,
      }));
      assert(
        metadata.canonicals.length === 1,
        `${expectedPage.route} does not have exactly one canonical`,
      );
      assert(
        metadata.canonicals[0] === absoluteUrl(`${expectedPage.route}/`),
        `${expectedPage.route} canonical is incoherent`,
      );
      assert(
        metadata.markdown.length === 1,
        `${expectedPage.route} does not have exactly one Markdown alternate`,
      );
      assert(
        metadata.markdown[0] === absoluteUrl(`${expectedPage.route}/index.md`),
        `${expectedPage.route} Markdown alternate is incoherent`,
      );
      assert(
        metadata.indexed === 1,
        `${expectedPage.route} is absent from Pagefind indexing markup`,
      );
    }

    for (const field of EXPECTED.fields) {
      await page.goto(`${staticSite.origin}${field.route}`);
      const count = await page.evaluate(
        (id) => document.querySelectorAll(`[id="${CSS.escape(id)}"]`).length,
        field.anchor,
      );
      assert(
        count === 1,
        `${field.route} does not contain one unique #${field.anchor}`,
      );
    }

    const selectors = EXPECTED.browser;
    await page.goto(`${staticSite.origin}${selectors.operationRoute}`, {
      waitUntil: "networkidle",
    });
    const cardinality = await page.evaluate((value) => {
      const count = (selector) => document.querySelectorAll(selector).length;
      return {
        main: count(value.main),
        codeRail: count(value.codeRail),
        apiNav: count(value.apiNav),
        searchTrigger: count(value.searchTrigger),
        searchDialog: count(value.searchDialog),
        themeControl: count(value.themeControl),
        menuTrigger: count(value.menuTrigger),
        mobileDialog: count(value.mobileDialog),
        skipLink: count(value.skipLink),
        agentDirective: count(value.agentDirective),
      };
    }, selectors);
    assert(
      JSON.stringify(cardinality) ===
        JSON.stringify({
          main: 1,
          codeRail: 1,
          // One nav tree since the sidebar rework: the drawer borrows the
          // rail's tree instead of rendering its own copy.
          apiNav: 1,
          searchTrigger: 1,
          searchDialog: 1,
          themeControl: 1,
          menuTrigger: 1,
          mobileDialog: 1,
          skipLink: 1,
          agentDirective: 1,
        }),
      `operation shell cardinality is incoherent: ${JSON.stringify(cardinality)}`,
    );
    const directiveLinks = await page
      .locator(selectors.agentDirective)
      .locator("a")
      .evaluateAll((links) => links.map((link) => link.href));
    assert(
      directiveLinks.includes(absoluteUrl("/api/charges/create/index.md")),
      "agent directive misses operation Markdown",
    );
    assert(
      directiveLinks.includes(apiLlmsUrl),
      "agent directive misses /api/llms.txt",
    );

    const indexedRoutes = await page.evaluate(async () => {
      const pagefind = await import("/pagefind/pagefind.js");
      await pagefind.init();
      const search = await pagefind.search(null);
      const data = await Promise.all(
        search.results.map((result) => result.data()),
      );
      return data
        .map((result) => new URL(result.url, window.location.origin).pathname)
        .filter((route) => route === "/api" || route.startsWith("/api/"));
    });
    assert(
      JSON.stringify(indexedRoutes.map(normalizeRoute).sort()) ===
        JSON.stringify(expectedRoutes),
      "complete Pagefind API route set differs from expected.json",
    );

    const trigger = page.locator(selectors.menuTrigger);
    await trigger.click();
    const drawer = page.locator(selectors.mobileDialog);
    await drawer.waitFor({ state: "visible" });
    assert(
      await drawer.evaluate(
        (element) => element.open && element.dataset.state === "open",
      ),
      "mobile drawer did not open",
    );
    await drawer.locator("[data-close-sidebar]").click();
    await page.waitForFunction(
      (selector) => !document.querySelector(selector)?.hasAttribute("open"),
      selectors.mobileDialog,
    );

    await page.setViewportSize({ width: 1600, height: 1000 });
    const language = page.locator("[data-nb-api-coderail] [data-nb-choice-select]");
    const options = await language.locator("option").count();
    assert(
      options >= 2,
      "generated code samples do not expose multiple languages",
    );
    const secondLanguage = await language
      .locator("option")
      .nth(1)
      .getAttribute("value");
    await language.selectOption(secondLanguage);
    assert(
      await page
        .locator(`[data-nb-choice-panel="${secondLanguage}"]`)
        .isVisible(),
      "sample language did not switch",
    );

    const responseTabs = page.locator("[data-nb-resp-trigger]");
    assert(
      (await responseTabs.count()) >= 2,
      "representative operation has no response-status switch",
    );
    await responseTabs.nth(1).click();
    assert(
      (await responseTabs.nth(1).getAttribute("aria-selected")) === "true",
      "response status did not switch",
    );

    await page.locator(selectors.searchTrigger).click();
    await page.locator("[data-search-input]").fill("Create a charge");
    await page
      .locator("[data-search-results] [role='option']")
      .first()
      .waitFor({ timeout: 10_000 });
    const resultLinks = await page
      .locator("[data-search-results] [role='option'] a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    assert(
      resultLinks.some((href) => href?.includes("/api/charges/create")),
      "Pagefind cannot find the representative operation",
    );

    // Scrolling the home loads every later part, even ones too short to move
    // its link out of range.
    await page.goto(`${staticSite.origin}/api/`, { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const parts = homeParts.length + 1;
    await page
      .waitForFunction((n) => document.querySelectorAll("[data-nb-ix-feed] [data-api-home-chunk]").length === n, parts, { timeout: 10_000 })
      .catch(() => {});
    const shown = await page.locator("[data-nb-ix-feed] [data-api-home-chunk]").count();
    assert(shown === parts, `scrolling the API home showed ${shown} of its ${parts} parts`);

    // A part that arrives while a filter hides the list doesn't pull in the
    // rest; clearing the filter resumes loading.
    assert(parts >= 3, "the API home needs three parts to check loading under a filter");
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const requested = [];
    await page.route("**/api/index/*/", async (route) => {
      requested.push(new URL(route.request().url()).pathname);
      if (requested.length === 1) await held;
      await route.continue();
    });
    await page.goto(`${staticSite.origin}/api/`);
    await page.waitForFunction(() => document.querySelector("[data-nb-ix-more-label]")?.textContent?.startsWith("Loading"));
    await page.locator("[data-nb-ix-input]").fill("charge");
    release();
    await page.waitForFunction(() => document.querySelectorAll("[data-nb-ix-feed] [data-api-home-chunk]").length >= 2);
    await page.waitForTimeout(500);
    assert(requested.length === 1, `filtering the API home still loaded ${requested.join(", ")}`);
    await page.locator("[data-nb-ix-input]").fill("");
    await page
      .waitForFunction((n) => document.querySelectorAll("[data-nb-ix-feed] [data-api-home-chunk]").length === n, parts, { timeout: 10_000 })
      .catch(() => {});
    const resumed = await page.locator("[data-nb-ix-feed] [data-api-home-chunk]").count();
    assert(resumed === parts, `clearing the API home's filter showed ${resumed} of its ${parts} parts`);
    await page.unroute("**/api/index/*/");
    assert(
      browserErrors.length === 0,
      `Chromium reported errors: ${browserErrors.join("; ")}`,
    );
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) {
      managedBrowsers.delete(browser);
      await browser.close().catch(() => {});
    }
    await closeServer(staticSite.server);
  }
}

async function assertBasePathMetadata() {
  phase("building generated consumer with non-root base");
  await run(
    "pnpm",
    ["exec", "astro", "build", "--base", "/docs", "--outDir", "dist-base"],
    { cwd: site, timeoutMs: 15 * 60_000 },
  );
  const operationHtml = await readFile(
    join(site, "dist-base", "api", "charges", "create", "index.html"),
    "utf8",
  );
  const operationCanonicalUrl = absoluteUrl("/docs/api/charges/create/");
  const operationMarkdownMetadataUrl = absoluteUrl(
    "/docs/api/charges/create/index.md",
  );
  assert(
    hasLinkTag(operationHtml, {
      rel: "canonical",
      href: operationCanonicalUrl,
    }),
    `non-root base metadata is missing ${operationCanonicalUrl}`,
  );
  assert(
    hasLinkTag(operationHtml, {
      rel: "alternate",
      type: "text/markdown",
      href: operationMarkdownMetadataUrl,
    }),
    `non-root base metadata is missing ${operationMarkdownMetadataUrl}`,
  );
  const operationMarkdownUrl = "/docs/api/charges/create/index.md";
  assert(
    operationHtml.includes(`data-md-url="${operationMarkdownUrl}"`),
    "non-root API page actions use an unbased Markdown URL",
  );
  assert(
    operationHtml.includes(`href="${operationMarkdownUrl}"`),
    "non-root API View as Markdown link uses an unbased URL",
  );
  const apiNav = /<nav[^>]*data-nb-api-nav[^>]*>([\s\S]*?)<\/nav>/.exec(
    operationHtml,
  )?.[1];
  assert(apiNav, "non-root operation page has no API navigation");
  for (const href of [
    "/docs/api/tags/charges/",
    "/docs/api/charges/create/",
  ]) {
    assert(
      apiNav.includes(`href="${href}"`),
      `non-root API navigation is missing canonical href ${href}`,
    );
  }
  const directive = /<aside[^>]*data-ai-agent-directive[^>]*>([\s\S]*?)<\/aside>/.exec(
    operationHtml,
  )?.[1];
  assert(directive, "non-root build has no agent directive");
  for (const url of [
    absoluteUrl("/docs/api/charges/create/index.md"),
    absoluteUrl("/docs/api/llms.txt"),
  ]) {
    assert(
      directive.includes(`href="${url}"`),
      `non-root agent directive is missing ${url}`,
    );
  }
  const operationMarkdown = await readFile(
    join(site, "dist-base", "api", "charges", "create", "index.md"),
    "utf8",
  );
  for (const url of [
    absoluteUrl("/docs/llms.txt"),
    absoluteUrl("/docs/api/charges/create/index.md"),
  ]) {
    assert(
      operationMarkdown.includes(url),
      `non-root base Markdown body is missing ${url}`,
    );
  }
  for (const match of operationMarkdown.matchAll(/\]\((\/[^)]*)\)/g)) {
    assert(
      /^\/docs(?:\/|$)/.test(match[1] ?? ""),
      `non-root API Markdown contains an unbased link: ${match[1]}`,
    );
  }
  const ordinaryHtml = await readFile(
    join(site, "dist-base", "guide", "index.html"),
    "utf8",
  );
  const ordinaryMarkdownPath = "/docs/guide/index.md";
  const ordinaryMarkdownUrl = absoluteUrl(ordinaryMarkdownPath);
  assert(
    ordinaryHtml.includes(`data-md-url="${ordinaryMarkdownPath}"`),
    "non-root ordinary page actions use an unbased Markdown URL",
  );
  assert(
    hasLinkTag(ordinaryHtml, {
      rel: "alternate",
      type: "text/markdown",
      href: ordinaryMarkdownUrl,
    }),
    "non-root ordinary Markdown metadata is missing its based URL",
  );
  const ordinaryDirective =
    /<aside[^>]*data-ai-agent-directive[^>]*>([\s\S]*?)<\/aside>/.exec(
      ordinaryHtml,
    )?.[1];
  assert(
    ordinaryDirective?.includes(`href="${ordinaryMarkdownUrl}"`),
    "non-root ordinary agent directive uses an unbased Markdown URL",
  );
  const referenceHtml = await readFile(
    join(site, "dist-base", "reference", "index.html"),
    "utf8",
  );
  for (const [surface, html, href] of [
    ["MDX", ordinaryHtml, "/docs/api/charges/create/"],
    ["Markdown", referenceHtml, "/docs/api/charges/list/"],
  ]) {
    assert(
      html.includes(`href="${href}"`),
      `non-root ${surface} prose citation does not resolve to ${href}`,
    );
  }
  const homeHtml = await readFile(join(site, "dist-base", "index.html"), "utf8");
  const notFoundHtml = await readFile(join(site, "dist-base", "404.html"), "utf8");
  for (const [surface, html] of Object.entries({
    operation: operationHtml,
    ordinary: ordinaryHtml,
    reference: referenceHtml,
    home: homeHtml,
    "not found": notFoundHtml,
  })) {
    for (const match of html.matchAll(/\shref="(\/(?!\/)[^"]*)"/g)) {
      assert(
        /^\/docs(?:\/|$)/.test(match[1] ?? ""),
        `non-root ${surface} HTML contains an unbased href: ${match[1]}`,
      );
    }
  }
  assert(
    homeHtml.includes('<meta property="og:type" content="website">'),
    "non-root homepage is not classified as a website",
  );
  assert(
    ordinaryHtml.includes('href="/docs/favicon.svg"'),
    "non-root favicon URL is malformed",
  );
  assert(
    ordinaryHtml.includes('rel="stylesheet" href="/docs/_nimbus/shiki.css"'),
    "non-root Shiki stylesheet URL is malformed",
  );
  const basedArtifacts = {
    "root agent index": [
      await readFile(join(site, "dist-base", "llms.txt"), "utf8"),
      [absoluteUrl("/docs/llms-full.txt"), absoluteUrl("/docs/api/llms.txt")],
    ],
    "API agent index": [
      await readFile(join(site, "dist-base", "api", "llms.txt"), "utf8"),
      [absoluteUrl("/docs/api/tags/llms.txt")],
    ],
    "API tags agent index": [
      await readFile(join(site, "dist-base", "api", "tags", "llms.txt"), "utf8"),
      [absoluteUrl("/docs/api/tags/charges/llms.txt")],
    ],
    // An operation is listed under its tag, as the sidebar groups it.
    "nested API agent index": [
      await readFile(join(site, "dist-base", "api", "tags", "charges", "llms.txt"), "utf8"),
      [absoluteUrl("/docs/api/charges/create/index.md")],
    ],
    "full documentation": [
      await readFile(join(site, "dist-base", "llms-full.txt"), "utf8"),
      [
        absoluteUrl("/docs/llms.txt"),
        absoluteUrl("/docs/api/charges/create/index.md"),
      ],
    ],
    "ordinary Markdown": [
      await readFile(join(site, "dist-base", "guide", "index.md"), "utf8"),
      [absoluteUrl("/docs/llms.txt"), absoluteUrl("/docs/guide/index.mdx")],
    ],
    robots: [
      await readFile(join(site, "dist-base", "robots.txt"), "utf8"),
      [absoluteUrl("/docs/sitemap-index.xml")],
    ],
  };
  for (const [artifact, [contents, urls]] of Object.entries(basedArtifacts)) {
    for (const url of urls) {
      assert(contents.includes(url), `non-root ${artifact} is missing ${url}`);
    }
  }

  phase("building generated consumer with a colliding base segment");
  await run(
    "pnpm",
    [
      "exec",
      "astro",
      "build",
      "--base",
      "/api",
      "--outDir",
      "dist-base-collision",
    ],
    { cwd: site, timeoutMs: 15 * 60_000 },
  );
  const collisionHtml = await readFile(
    join(
      site,
      "dist-base-collision",
      "api",
      "charges",
      "create",
      "index.html",
    ),
    "utf8",
  );
  const collisionMarkdown = await readFile(
    join(
      site,
      "dist-base-collision",
      "api",
      "charges",
      "create",
      "index.md",
    ),
    "utf8",
  );
  for (const url of [
    absoluteUrl("/api/api/charges/create/index.md"),
    absoluteUrl("/api/api/llms.txt"),
  ]) {
    assert(
      collisionHtml.includes(`href="${url}"`),
      `colliding base metadata or agent surface is missing ${url}`,
    );
  }
  assert(
    collisionMarkdown.includes(
      absoluteUrl("/api/api/charges/create/index.md"),
    ),
    "colliding base Markdown source URL dropped a route segment",
  );
  ok("non-root base is preserved across metadata, navigation, and agent surfaces");
}

async function execute() {
  const started = Date.now();
  const workspacePackage = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  assert(
    satisfies(process.versions.node, workspacePackage.engines.node, {
      includePrerelease: true,
    }),
    `Node ${workspacePackage.engines.node} is required; found ${process.version}`,
  );
  const pnpmVersion = (
    await run("pnpm", ["--version"], { timeoutMs: 30_000 })
  ).stdout.trim();
  assert(
    `pnpm@${pnpmVersion}` === workspacePackage.packageManager.split("+")[0],
    `ambient ${workspacePackage.packageManager} is required; found pnpm ${pnpmVersion}. Regenerate scripts/fixtures/api-reference/pnpm-lock.yaml.template when upgrading pnpm`,
  );
  ok(`preflight Node ${process.version}, pnpm ${pnpmVersion}`);

  await assertRecipeFixtureParity();
  ok("public API route recipe matches the acceptance overlay");

  phase("generating registry");
  const registryBefore = await readFile(REGISTRY_INDEX, "utf8");
  await run("pnpm", ["--filter", "@nimbus/www", "generate-registry"]);
  const registryAfter = await readFile(REGISTRY_INDEX, "utf8");
  assert(
    registryAfter === registryBefore,
    "registry generation changed _registry.generated.ts; commit the generated source first",
  );
  const registryItems = await loadRegistryTree("api-layout");
  const apiLayout = registryItems.find((item) => item.name === "api-layout");
  assert(apiLayout, "generated registry has no api-layout payload");
  assert(
    JSON.stringify([...apiLayout.dependencies].sort()) ===
      JSON.stringify([...PINNED_REGISTRY_PEERS].sort()),
    `api-layout registry peers are not pinned exactly: ${apiLayout.dependencies.join(", ")}`,
  );
  ok(`generated registry tree (${registryItems.length} items)`);

  phase("building framework, scaffolder, and templates");
  await run("pnpm", [
    "--filter",
    "./packages/nimbus-docs",
    "--filter",
    "./packages/create-nimbus-docs",
    "build",
  ]);
  await run("pnpm", ["build:templates"]);

  packRoot = await mkdtemp(join(tmpdir(), "nimbus-api-pack-"));
  workRoot = await mkdtemp(join(tmpdir(), "nimbus-api-check-"));
  phase("packing local Nimbus and scaffolding generated empty variant");
  await run("pnpm", [
    "--filter",
    "./packages/nimbus-docs",
    "exec",
    "pnpm",
    "pack",
    "--pack-destination",
    packRoot,
  ]);
  const tarballName = (await readdir(packRoot)).find((name) =>
    name.endsWith(".tgz"),
  );
  assert(tarballName, `no Nimbus tarball was produced in ${packRoot}`);
  await run(
    "node",
    [
      SCAFFOLDER,
      "consumer",
      "--yes",
      "--deploy", "other",
      "--skip-install",
      "--no-git",
      "--content",
      "empty",
      "--package-manager",
      "pnpm",
      "--template-dir",
      GENERATED,
    ],
    { cwd: workRoot },
  );
  site = join(workRoot, "consumer");
  await mkdir(join(site, "vendor"), { recursive: true });
  await cp(
    join(packRoot, tarballName),
    join(site, "vendor", "nimbus-docs.tgz"),
  );

  const consumerPackagePath = join(site, "package.json");
  const consumerPackage = JSON.parse(
    await readFile(consumerPackagePath, "utf8"),
  );
  // Keep this frozen consumer on the last Wrangler starter baseline.
  consumerPackage.dependencies.astro = "7.4.8";
  consumerPackage.devDependencies.wrangler = "^4.95.0";
  let nimbusDependencyField;
  for (const field of ["dependencies", "devDependencies"]) {
    if (consumerPackage[field]?.["@cloudflare/nimbus-docs"]) {
      consumerPackage[field]["@cloudflare/nimbus-docs"] =
        "file:vendor/nimbus-docs.tgz";
      assert(
        !nimbusDependencyField,
        "generated scaffold declares @cloudflare/nimbus-docs more than once",
      );
      nimbusDependencyField = field;
    }
  }
  assert(
    nimbusDependencyField,
    "generated scaffold has no @cloudflare/nimbus-docs dependency",
  );
  consumerPackage.dependencies ??= {};
  Object.assign(consumerPackage.dependencies, PEERS);
  consumerPackage.packageManager = `pnpm@${pnpmVersion}`;
  await writeFile(
    consumerPackagePath,
    `${JSON.stringify(consumerPackage, null, 2)}\n`,
  );
  await assertNoSourceShortcut();
  const initialNimbus = JSON.parse(
    await readFile(join(site, "nimbus.json"), "utf8"),
  );
  // `add` keeps a component, unrecorded, only when a file it would write
  // already exists with different content; identical files are up to date.
  for (const item of registryItems) {
    item.hadConflict = (
      await Promise.all(
        item.files.map(async (file) => {
          const target = join(site, "src", file.path);
          return (await exists(target)) && (await readFile(target, "utf8")) !== file.content;
        }),
      )
    ).some(Boolean);
  }
  ok("generated empty scaffold has no API UI or route source");

  const consumerPnpmVersion = (
    await run("pnpm", ["--version"], { cwd: site, timeoutMs: 30_000 })
  ).stdout.trim();
  assert(
    consumerPnpmVersion === pnpmVersion,
    `consumer selected pnpm ${consumerPnpmVersion}; expected ${pnpmVersion}`,
  );

  phase("applying reviewed consumer lock and installing frozen graph");
  const tarball = await readFile(join(site, "vendor", "nimbus-docs.tgz"));
  const tarballIntegrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
  const lockTemplate = await readFile(LOCK_TEMPLATE, "utf8");
  assert(
    occurrences(lockTemplate, TARBALL_INTEGRITY_PLACEHOLDER) === 1,
    "consumer lock template must contain exactly one tarball integrity placeholder",
  );
  assert(
    occurrences(lockTemplate, NIMBUS_VERSION_PLACEHOLDER) === 1,
    "consumer lock template must contain exactly one Nimbus version placeholder",
  );
  const nimbusPackage = JSON.parse(await readFile(NIMBUS_PACKAGE, "utf8"));
  assert(
    typeof nimbusPackage.version === "string" &&
      satisfies(nimbusPackage.version, "*", { includePrerelease: true }),
    "Nimbus package version must be valid semver",
  );
  // Only the local artifact's version and integrity vary with a release.
  // Dependency resolutions and the remaining package metadata stay reviewed.
  const frozenLock = lockTemplate
    .replace(TARBALL_INTEGRITY_PLACEHOLDER, tarballIntegrity)
    .replace(NIMBUS_VERSION_PLACEHOLDER, nimbusPackage.version);
  assertFrozenNimbusMetadata(frozenLock, nimbusPackage, consumerPackage);
  const lockPath = join(site, "pnpm-lock.yaml");
  await writeFile(lockPath, frozenLock);
  assert(
    frozenLock.includes("file:vendor/nimbus-docs.tgz"),
    "consumer lock does not resolve the local Nimbus tarball",
  );
  assert(
    !frozenLock.includes("workspace:"),
    "consumer lock contains workspace: source shortcut",
  );
  assert(
    !frozenLock.includes("link:"),
    "consumer lock contains link: source shortcut",
  );
  const lockHash = sha256(normalizeLockForComparison(frozenLock));
  await run("pnpm", ["install", "--frozen-lockfile"], {
    cwd: site,
    timeoutMs: 15 * 60_000,
  });
  assert(
    sha256(normalizeLockForComparison(await readFile(lockPath, "utf8"))) ===
      lockHash,
    "frozen install changed the consumer lock",
  );
  const canonicalSite = await realpath(site);
  const installedRoot = await realpath(
    join(site, "node_modules", "@cloudflare", "nimbus-docs"),
  );
  assert(
    installedRoot.startsWith(`${canonicalSite}${sep}`),
    `Nimbus resolved outside the consumer: ${installedRoot}`,
  );
  assert(
    installedRoot.includes(
      "@cloudflare+nimbus-docs@file+vendor+nimbus-docs.tgz",
    ),
    `Nimbus was not installed from the consumer-local tarball: ${installedRoot}`,
  );
  assert(
    await exists(join(installedRoot, "dist", "cli", "index.js")),
    "installed packed Nimbus has no built CLI",
  );
  const installedNimbus = JSON.parse(
    await readFile(join(installedRoot, "package.json"), "utf8"),
  );
  assert(
    installedNimbus.version === nimbusPackage.version,
    `installed Nimbus version ${installedNimbus.version} differs from packed ${nimbusPackage.version}`,
  );
  assert(
    sameJson(packageMetadata(installedNimbus), packageMetadata(nimbusPackage)),
    "packed Nimbus dependency metadata differs from its source package.json",
  );

  // The reviewed lock includes the pinned peers. Remove their declarations and
  // root links so the registry CLI must add and link them back into the graph.
  for (const name of Object.keys(PEERS)) {
    delete consumerPackage.dependencies[name];
    const peerPath = join(site, "node_modules", ...name.split("/"));
    await rm(peerPath, { recursive: true, force: true });
    assert(!(await exists(peerPath)), `${name} remained linked before registry add`);
  }
  await writeFile(
    consumerPackagePath,
    `${JSON.stringify(consumerPackage, null, 2)}\n`,
  );

  phase("installing api-layout through generated local registry");
  const registry = await startRegistry();
  let addResult;
  try {
    addResult = await run("pnpm", ["exec", "nimbus-docs", "add", "api-layout", "--yes"], {
      cwd: site,
      env: { NIMBUS_REGISTRY_URL: registry.url },
      timeoutMs: 15 * 60_000,
    });
  } finally {
    await stopRecord(registry.record);
  }
  const postAddLock = normalizeLockForComparison(await readFile(lockPath, "utf8"));
  const normalizedFrozen = normalizeLockForComparison(frozenLock);
  if (postAddLock !== normalizedFrozen)
    reportLockDiff(normalizedFrozen, postAddLock);
  assert(
    sha256(postAddLock) === lockHash,
    "registry add changed the frozen consumer lock",
  );
  const addOutput = `${addResult.stdout}\n${addResult.stderr}`;
  assert(
    !addOutput.includes("Dependency install failed") &&
      !addOutput.includes("Could not install"),
    "registry CLI reported a dependency installation failure",
  );
  assert(
    PINNED_REGISTRY_PEERS.every((dependency) => addOutput.includes(dependency)),
    "registry CLI did not report installing all three pinned peers",
  );
  await assertProvenance(registryItems, registry.url, initialNimbus);
  for (const apiComponent of [
    "api-layout",
    "api-sidebar",
    "api-field-row",
    "api-code-rail",
  ]) {
    assert(
      await exists(join(site, "src", "components", "ui", apiComponent)),
      `registry did not install ${apiComponent}`,
    );
  }
  const installedPackage = JSON.parse(
    await readFile(consumerPackagePath, "utf8"),
  );
  for (const [name, version] of Object.entries(PEERS)) {
    assert(
      installedPackage.dependencies?.[name] === version,
      `${name} is not declared at ${version}`,
    );
    const peerPackage = JSON.parse(
      await readFile(
        join(site, "node_modules", ...name.split("/"), "package.json"),
        "utf8",
      ),
    );
    assert(
      peerPackage.version === version,
      `${name}@${peerPackage.version} installed; expected ${version}`,
    );
  }
  ok("registry UI, exact optional peers, and provenance are installed");

  phase("applying API fixture and thin route overlay");
  await applyOverlay();
  phase("statically checking generated consumer");
  await assertStaticCheck();
  phase("typechecking generated consumer");
  await run("pnpm", ["typecheck"], { cwd: site, timeoutMs: 15 * 60_000 });
  phase("building generated consumer");
  const buildResult = await run("pnpm", ["build"], {
    cwd: site,
    timeoutMs: 15 * 60_000,
  });
  const buildOutput = `${buildResult.stdout}\n${buildResult.stderr}`;
  const indexDiagnostic = `Indexed ${EXPECTED.pages.length} API pages for "api".`;
  assert(
    buildOutput.includes(indexDiagnostic),
    `build output is missing API indexing diagnostic: ${indexDiagnostic}`,
  );
  assert(
    sha256(normalizeLockForComparison(await readFile(lockPath, "utf8"))) ===
      lockHash,
    "typecheck/build changed the frozen consumer lock",
  );

  phase(
    "asserting artifacts, metadata, coordinates, Pagefind, and Chromium behavior",
  );
  await assertArtifactsAndSmoke(join(site, "dist"));
  await assertBasePathMetadata();
  await assertLegacyShapeOutput();
  assert(
    sha256(normalizeLockForComparison(await readFile(lockPath, "utf8"))) ===
      lockHash,
    "non-root-base or legacy-shape builds changed the frozen consumer lock",
  );
  ok(
    `complete acceptance contract passed in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    abortReason = `interrupted by ${signal}`;
    await shutdown();
    await removeTemps();
    process.kill(process.pid, signal);
  });
}

let globalTimer;
const globalTimeout = new Promise((_, reject) => {
  globalTimer = setTimeout(() => {
    timedOutGlobally = true;
    abortReason = `global timeout after ${Math.round(GLOBAL_TIMEOUT_MS / 60_000)} minutes`;
    void shutdown();
    reject(new CheckError(abortReason));
  }, GLOBAL_TIMEOUT_MS);
  globalTimer.unref?.();
});

const execution = execute();
try {
  await Promise.race([execution, globalTimeout]);
  succeeded = true;
} catch (error) {
  process.exitCode = 1;
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`\n${PREFIX} FAIL - ${message}\n`);
  if (activeCommand)
    process.stderr.write(`${PREFIX} failed command: ${activeCommand}\n`);
} finally {
  clearTimeout(globalTimer);
  await shutdown();
  await Promise.race([
    execution.catch(() => {}),
    new Promise((resolveWait) => setTimeout(resolveWait, 10_000)),
  ]);
  const keep =
    process.env.NIMBUS_KEEP_API_CHECK === "1" && !process.env.CI && !succeeded;
  if (keep && site) {
    process.stderr.write(`${PREFIX} retained failed consumer at ${site}\n`);
  } else {
    await removeTemps();
  }
  if (timedOutGlobally) process.exit(1);
}

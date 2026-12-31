import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "node:test";

const CLI = fileURLToPath(new URL("../../src/cli/index.ts", import.meta.url));
const TSX = import.meta.resolve("tsx");
const SENTINEL = "FAKE-PM-STDOUT-SENTINEL";

// The agent-facing --json contract: nothing but the JSON payload may reach
// stdout. A --fix install shells out to the package manager, whose stdout must
// not corrupt the stream. Drive the real CLI with a fake pnpm that pollutes
// stdout and assert the payload still parses.
test("check --json --fix --yes: installer stdout never corrupts the JSON payload", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-json-iso-"));
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin, { recursive: true });

  const fakePnpm = path.join(bin, "pnpm");
  fs.writeFileSync(
    fakePnpm,
    `#!/usr/bin/env node\nprocess.stdout.write("${SENTINEL}\\n");\nprocess.exit(0);\n`,
  );
  fs.chmodSync(fakePnpm, 0o755);

  // pnpm-lock.yaml forces pnpm detection; search-on + no pagefind → a fixable
  // install finding, which is what triggers the shell-out under test.
  fs.writeFileSync(path.join(dir, "package.json"), `{ "name": "fixture" }`);
  fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
  fs.writeFileSync(
    path.join(dir, "astro.config.ts"),
    `import nimbus from "@cloudflare/nimbus-docs";\nexport default { integrations: [nimbus({ site: "https://docs.example.com", title: "X" })] };`,
  );

  try {
    const res = spawnSync(
      process.execPath,
      ["--import", TSX, CLI, "check", "--json", "--fix", "--yes"],
      {
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}` },
      },
    );

    assert.ok(!res.stdout.includes(SENTINEL), "installer stdout leaked into the payload");
    let parsed: { ok: boolean; status: string; readiness: string };
    assert.doesNotThrow(() => {
      parsed = JSON.parse(res.stdout);
    }, `stdout is not valid JSON:\n${res.stdout}`);
    assert.equal(typeof parsed!.status, "string");
    assert.equal(typeof parsed!.readiness, "string");
    // The fix was attempted (fake pnpm ran) but pagefind is still unresolvable.
    assert.equal(res.status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("check --fix without a terminal asks for --yes when only installs remain", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-fix-remedy-"));
  fs.writeFileSync(path.join(dir, "package.json"), `{ "name": "fixture" }`);
  fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
  fs.writeFileSync(
    path.join(dir, "astro.config.ts"),
    `import nimbus from "@cloudflare/nimbus-docs";\nexport default { integrations: [nimbus({ site: "https://docs.example.com", title: "X" })] };`,
  );
  try {
    const res = spawnSync(process.execPath, ["--import", TSX, CLI, "check", "--env", "--fix"], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1" },
    });
    assert.match(res.stdout, /run `pnpm dlx @cloudflare\/nimbus-docs check --fix --yes`/, res.stdout + res.stderr);
    assert.doesNotMatch(res.stdout, /in a terminal/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("check --fix without a terminal names the skipped prompt even when only a warning remains", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-fix-terminal-"));
  fs.writeFileSync(path.join(dir, "package.json"), `{ "name": "fixture" }`);
  fs.writeFileSync(path.join(dir, "package-lock.json"), "{}\n");
  fs.writeFileSync(
    path.join(dir, "astro.config.ts"),
    `import nimbus from "@cloudflare/nimbus-docs";\nexport default { integrations: [nimbus({ site: "https://example.com", title: "X", search: false })] };`,
  );
  try {
    const res = spawnSync(process.execPath, ["--import", TSX, CLI, "check", "--env", "--fix"], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
    assert.match(
      res.stdout,
      /Some fixes ask for a value: edit it by hand, or run `npx @cloudflare\/nimbus-docs check --fix` in an interactive terminal/,
      res.stdout + res.stderr,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function largeReport(t: TestContext, severity: "error" | "warn") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-json-pipe-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "src/content/docs"), { recursive: true });
  const count = 1200;
  fs.writeFileSync(
    path.join(dir, "src/content/docs/page.mdx"),
    "---\ntitle: Page\n---\n" + "* item\n".repeat(count),
  );
  fs.mkdirSync(path.join(dir, ".nimbus"));
  fs.writeFileSync(
    path.join(dir, ".nimbus/lint.json"),
    JSON.stringify({ version: 1, markdownFeatures: {}, rules: { "nimbus/list-marker-style": severity } }),
  );
  return { dir, count };
}

test("lint and check finish writing large JSON reports to a pipe before exiting", (t) => {
  const { dir, count } = largeReport(t, "error");
  for (const args of [
    ["lint", "--format", "json"],
    ["check", "--lint", "--json"],
  ]) {
    const res = spawnSync(process.execPath, ["--import", TSX, CLI, ...args], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 2 * 1024 * 1024,
    });
    assert.equal(res.status, 1, res.stderr);
    assert.equal(JSON.parse(res.stdout).summary.errors, count);
  }
});

test("lint keeps its success exit code when the reader closes a warnings-only pipe early", { skip: process.platform === "win32" }, (t) => {
  const { dir } = largeReport(t, "warn");
  const res = spawnSync(
    "bash",
    ["-o", "pipefail", "-c", '"$@" | head -c 100', "bash", process.execPath, "--import", TSX, CLI, "lint", "--format", "json"],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.length, 100);
  assert.equal(res.stderr, "");
});

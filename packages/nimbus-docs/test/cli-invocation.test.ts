// User-facing CLI hints must print a runnable invocation: the local bin for a
// pnpm/yarn project that declares the package, otherwise the scoped package
// (unscoped `nimbus-docs` on npm is a different, legacy package).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  addCommand,
  CLI_PACKAGE,
  invocation,
  updateCommand,
} from "../src/cli/pm.js";
import { getCommand, MANAGERS, type Manager } from "../src/lib/pkgm.js";

const LOCKFILE: Record<Manager, string> = {
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
  yarn: "yarn.lock",
  bun: "bun.lockb",
};

const DLX: Record<Manager, string> = {
  npm: "npx",
  pnpm: "pnpm dlx",
  yarn: "yarn dlx",
  bun: "bunx",
};

const INSTALLED: Record<Manager, string> = {
  npm: `npx ${CLI_PACKAGE}`,
  pnpm: "pnpm nimbus-docs",
  yarn: "yarn nimbus-docs",
  bun: `bunx ${CLI_PACKAGE}`,
};

const ADD: Record<Manager, string> = {
  npm: "npm install",
  pnpm: "pnpm add",
  yarn: "yarn add",
  bun: "bun add",
};

// A temp cwd carrying exactly one lockfile — detectPackageManager checks cwd
// lockfiles before the ambient user-agent, so detection is deterministic here
// regardless of which PM actually runs the test suite.
function withLock(mgr: Manager, fn: (cwd: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "nb-inv-"));
  writeFileSync(join(dir, LOCKFILE[mgr]), "");
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The bare, unscoped bin token — must never appear in a printed hint.
const BARE_BIN = /(^|\s)nimbus-docs(\s|$)/;

for (const mgr of MANAGERS) {
  test(`invocation() → scoped ${DLX[mgr]} for ${mgr}`, () => {
    withLock(mgr, (cwd) => {
      const cmd = invocation("list", cwd);
      assert.equal(cmd, `${DLX[mgr]} ${CLI_PACKAGE} list`);
      assert.ok(cmd.includes(CLI_PACKAGE), "must be scoped");
      assert.ok(!BARE_BIN.test(cmd), `must not print the bare unscoped bin: ${cmd}`);
    });
  });

  test(`invocation() → ${INSTALLED[mgr]} for a ${mgr} project that declares the package`, () => {
    withLock(mgr, (cwd) => {
      writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { [CLI_PACKAGE]: "^0.15.0" } }));
      assert.equal(invocation("migrate --dry-run", cwd), `${INSTALLED[mgr]} migrate --dry-run`);
      const nested = join(cwd, "docs");
      mkdirSync(nested);
      writeFileSync(join(nested, LOCKFILE[mgr]), "");
      assert.equal(invocation("check", nested), `${INSTALLED[mgr]} check`);
      // A sibling workspace that doesn't declare it can't run the bin.
      const other = join(cwd, "packages", "other");
      mkdirSync(other, { recursive: true });
      writeFileSync(join(other, "package.json"), "{}");
      writeFileSync(join(other, LOCKFILE[mgr]), "");
      assert.equal(invocation("check", other), `${DLX[mgr]} ${CLI_PACKAGE} check`);
    });
  });

  test(`updateCommand() → ${ADD[mgr]} …@latest for ${mgr}`, () => {
    withLock(mgr, (cwd) => {
      assert.equal(updateCommand(cwd), `${ADD[mgr]} ${CLI_PACKAGE}@latest`);
    });
  });
}

test("invocation() with combined flags emits no stray `--` (npm dlx)", () => {
  withLock("npm", (cwd) => {
    assert.equal(invocation("list --type ui", cwd), `npx ${CLI_PACKAGE} list --type ui`);
  });
});

test("invocation() preserves a pipe verbatim", () => {
  withLock("pnpm", (cwd) => {
    assert.equal(
      invocation("add 404-page --print | claude", cwd),
      `pnpm dlx ${CLI_PACKAGE} add 404-page --print | claude`,
    );
  });
});

test("pnpm dependency installs permit a generated workspace root", () => {
  assert.deepEqual(addCommand("pnpm", ["example@1.0.0"]), {
    bin: "pnpm",
    args: [
      "add",
      "--ignore-workspace-root-check",
      "example@1.0.0",
    ],
  });
});

test("adapter dependency installs can pin exact resolved versions", () => {
  assert.deepEqual(addCommand("pnpm", ["example@1.0.0"], { exact: true }), {
    bin: "pnpm",
    args: [
      "add",
      "--ignore-workspace-root-check",
      "--save-exact",
      "example@1.0.0",
    ],
  });
  assert.deepEqual(addCommand("npm", ["example@1.0.0"], { exact: true }), {
    bin: "npm",
    args: ["install", "--save-exact", "example@1.0.0"],
  });
  assert.deepEqual(addCommand("yarn", ["example@1.0.0"], { exact: true }), {
    bin: "yarn",
    args: ["add", "--exact", "example@1.0.0"],
  });
  assert.deepEqual(addCommand("bun", ["example@1.0.0"], { exact: true }), {
    bin: "bun",
    args: ["add", "--exact", "example@1.0.0"],
  });
});

test("getCommand dlx never inserts a stray `--` for any PM", () => {
  for (const mgr of MANAGERS) {
    const cmd = getCommand(mgr, "dlx", CLI_PACKAGE, { args: "list --type ui" })!;
    assert.ok(!cmd.includes(" -- "), `${mgr}: ${cmd}`);
    assert.ok(!BARE_BIN.test(cmd), `${mgr}: ${cmd}`);
  }
});

test("getCommand add spells the verb and the dev flag in full", () => {
  assert.deepEqual(
    MANAGERS.map((mgr) => getCommand(mgr, "add", "x", { dev: true })),
    ["npm install --save-dev x", "yarn add --dev x", "pnpm add --save-dev x", "bun add --dev x"],
  );
  assert.equal(getCommand("npm", "add", "x"), "npm install x");
});

test("getCommand exec runs the installed CLI under every PM, matching invocation()", () => {
  assert.deepEqual(
    MANAGERS.map((mgr) => getCommand(mgr, "exec", CLI_PACKAGE, { args: "list" })),
    ["npx @cloudflare/nimbus-docs list", "yarn nimbus-docs list", "pnpm nimbus-docs list", "bunx @cloudflare/nimbus-docs list"],
  );
  assert.equal(getCommand("pnpm", "exec", "astro", { args: "check" }), "pnpm astro check");
  assert.equal(getCommand("yarn", "exec", `${CLI_PACKAGE}@0.15.1`, { args: "list" }), "yarn nimbus-docs list");
});

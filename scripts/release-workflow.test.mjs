// The Release workflow keeps unlocked and build work away from credentials.
// A job that can publish, push or deploy runs only the repo's code and its
// locked toolchain: no restored cache, no install scripts, no builds, and no
// Wrangler config that a build wrote.

import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { validateOutput } from "./deploy-config-drift.mjs";
import { join, posix } from "node:path";
import test from "node:test";
import { parse } from "yaml";

const workflow = parse(readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8"));
const jobs = Object.entries(workflow.jobs);

const usesSecrets = (job) => JSON.stringify(job).includes("secrets.");
const credentialed = ([, job]) =>
  job.permissions?.["id-token"] === "write" || job.permissions?.contents === "write" || usesSecrets(job);
const runs = (job) => job.steps.filter((step) => step.run).map((step) => ({ step, run: step.run }));
const setupVp = (job) => job.steps.filter((step) => String(step.uses).startsWith("voidzero-dev/setup-vp@"));
const assertNoCache = (step, name) => {
  for (const input of ["cache", "cache-toolchain"]) assert.equal(step.with?.[input], undefined, `${name} restores a cache`);
  // The action would otherwise install by itself, with install scripts on.
  assert.equal(step.with?.["run-install"], false, `${name} installs in the setup step`);
};

test("credentialed jobs restore no cache and install with scripts off", () => {
  const names = jobs.filter(credentialed).map(([name]) => name);
  assert.deepEqual(names.sort(), ["deploy-demo-weather", "deploy-www", "release"]);
  for (const [name, job] of jobs.filter(credentialed)) {
    assert.equal(setupVp(job).length, 1, `${name} sets up Vite+`);
    for (const step of setupVp(job)) assertNoCache(step, name);
    for (const { run } of runs(job)) {
      for (const install of run.match(/\b(?:pnpm|vp) install[^\n]*/g) ?? []) {
        assert.match(install, /--frozen-lockfile/, `${name}: ${install}`);
        assert.match(install, /--ignore-scripts/, `${name}: ${install}`);
      }
    }
  }
});

test("credentialed jobs build, pack and verify nothing", () => {
  const forbidden = [
    /\bpnpm (?:--filter \S+ )*(?:run )?build\b/,
    /\bvp (?:run [^\n]*\bbuild|build|pack)\b/,
    /\bastro build\b/,
    /release\.mjs (?:pack|verify)\b/,
    /release\.mjs publish(?! --from)/,
    /templates-check|upgrades:check/,
  ];
  for (const [name, job] of jobs.filter(credentialed)) {
    for (const { run } of runs(job)) {
      for (const pattern of forbidden) assert.doesNotMatch(run, pattern, `${name} runs ${pattern}`);
    }
    for (const step of job.steps) {
      if (step.with?.publish) assert.match(step.with.publish, /release\.mjs publish --from /, name);
    }
  }
});

test("a credentialed Wrangler run reads only a checked-in config", () => {
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [name, job] of jobs.filter(credentialed)) {
    const steps = runs(job);
    steps.forEach(({ step, run }, index) => {
      if (!/\bwrangler (?:deploy|preview)\b/.test(run)) return;
      for (const [, config] of run.matchAll(/--config (\S+)/g)) {
        assert.match(run, new RegExp(`--config ${escape(config)} --tsconfig "\\$PWD/tsconfig\\.json"`), `${name} names its tsconfig`);
        // A config outside the build's output is the release commit's own
        // file, checked in beside the code it deploys.
        if (!/(^|\/)dist\//.test(config)) {
          const dir = step["working-directory"] ?? ".";
          assert.ok(existsSync(new URL(`../${dir}/${config}`, import.meta.url)), `${name}: ${config} is checked in`);
          // Nothing in the job may replace it: no download over its folder,
          // and no command that writes the file.
          const folder = posix.normalize(posix.join(dir, posix.dirname(config)));
          for (const download of job.steps.filter((s) => String(s.uses).startsWith("actions/download-artifact@"))) {
            const into = posix.normalize(String(download.with?.path ?? "."));
            assert.ok(into !== "." && folder !== into && !folder.startsWith(`${into}/`), `${name} downloads over ${config}`);
          }
          for (const line of steps.flatMap((s) => s.run.split("\n"))) {
            if (line.includes(config) && !line.includes(`--config ${config}`)) {
              assert.doesNotMatch(line, /\b(?:cp|mv|tee|install|ln)\b|>/, `${name} writes ${config}`);
            }
          }
          continue;
        }
        // A config in the build's output must be a checked-in file copied
        // there by this job, after any Wrangler redirect the build may have
        // left is removed.
        const before = steps.slice(0, index + 1).map((s) => s.run).join("\n");
        assert.match(before, new RegExp(`\\bcp (?!dist/)\\S+ ${escape(config)}`), `${name} copies its config`);
        assert.match(before, /rm -rf \.wrangler/, `${name} removes a build's Wrangler redirect`);
        // The download sits beside the config: anything in it that isn't a
        // module would configure the deploy (a tsconfig.json, an .env).
        assert.match(before, /find dist\/server [^\n]*-delete/, `${name} prunes the server output`);
      }
    });
    for (const step of job.steps.filter((s) => String(s.uses).startsWith("actions/download-artifact@"))) {
      assert.doesNotMatch(String(step.with?.path), /\.wrangler/, `${name} downloads a Wrangler redirect`);
    }
  }
});

test("verify-release holds nothing and restores no cache; release needs it and neither runs on dispatch", () => {
  const verify = workflow.jobs["verify-release"];
  assert.deepEqual(verify.permissions, { contents: "read" });
  assert.equal(verify.environment, undefined);
  assert.equal(usesSecrets(verify), false);
  assert.equal(setupVp(verify).length, 1);
  for (const step of setupVp(verify)) assertNoCache(step, "verify-release");
  const checkout = verify.steps.find((step) => String(step.uses).startsWith("actions/checkout@"));
  assert.equal(checkout.with?.["persist-credentials"], false);

  const release = workflow.jobs.release;
  assert.deepEqual([release.needs].flat(), ["verify-release"]);
  for (const job of [verify, release]) assert.equal(job.if, "github.event_name == 'push'");
  // The expected digests come from verify-release's outputs, never the artifact.
  const env = release.steps.find((step) => step.with?.publish)?.env ?? {};
  for (const name of ["RELEASE_NIMBUS_INTEGRITY", "RELEASE_CLI_INTEGRITY", "RELEASE_TEMPLATES_DIGEST"]) {
    assert.match(String(env[name]), /^\$\{\{ needs\.verify-release\.outputs\.\w+ \}\}$/, name);
  }
});

for (const app of ["demo", "www"]) {
  test(`${app} requires release settings and deploys the rehearsed output`, () => {
    const suffix = app === "demo" ? "demo-weather" : "www";
    const build = runs(workflow.jobs[`build-${suffix}`]).map(({ run }) => run).join("\n");
    assert.match(build, /test -f "\$file"[\s\S]*exit 1[\s\S]*cf build --mode production[\s\S]*deploy-config-drift/);
    const steps = runs(workflow.jobs[`deploy-${suffix}`]);
    const dry = steps.findIndex(({ run }) => run.includes("cf deploy --prebuilt --dry-run"));
    assert.ok(dry >= 0);
    assert.equal(steps[dry].step.env, undefined);
    assert.match(steps[dry].run, /deploy-config-drift/);
    assert.ok(steps.slice(dry + 1).some(({ run }) => /cf deploy --prebuilt\n/.test(run)));
  });

  test(`${app} accepts new chunks and rejects unreviewed deployment inputs`, (t) => {
    const root = mkdtempSync(join(tmpdir(), "nimbus-drift-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const reviewed = new URL(`../apps/${app}/cloudflare-output/`, import.meta.url);
    const source = join(root, "artifact");
    cpSync(reviewed, source, { recursive: true });
    const worker = join(source, "workers/default");
    const bundle = join(worker, "bundle");
    mkdirSync(bundle);
    mkdirSync(join(worker, "assets"));
    writeFileSync(join(worker, "assets/.headers"), "headers");
    writeFileSync(join(bundle, "entry.mjs"), "");
    const { manifest } = JSON.parse(readFileSync(join(worker, "worker.config.json")));
    for (const file of Object.keys(manifest.modules)) {
      mkdirSync(join(bundle, posix.dirname(file)), { recursive: true });
      writeFileSync(join(bundle, file), "");
    }
    writeFileSync(join(bundle, "a.mjs"), "");
    const check = () => validateOutput(source, reviewed.pathname);
    check();
    renameSync(join(bundle, "a.mjs"), join(bundle, "b.mjs"));
    validateOutput(source, reviewed.pathname, join(root, "restored"));
    for (const [file, changes] of [
      ["config.json", [{ buildContext: { mode: "test", isPreview: false } }]],
      ["workers/default/worker.config.json", [
        { name: "other" }, { domains: ["unknown.example"] }, { env: {} },
        { manifest: { type: "partial", mainModule: "../entry.mjs", modules: {} } },
        { manifest: { type: "partial", mainModule: "entry.mjs", modules: { "missing.mjs": {} } } },
      ]],
    ]) {
      const path = join(source, file);
      const original = readFileSync(path);
      rmSync(path);
      assert.throws(check);
      for (const change of changes) {
        writeFileSync(path, JSON.stringify({ ...JSON.parse(original), ...change }));
        assert.throws(check);
      }
      writeFileSync(path, original);
    }
    for (const file of ["workers/other", "workers/default/bundle/.env", "config.extra.json"]) {
      writeFileSync(join(source, file), "");
      assert.throws(check);
      rmSync(join(source, file));
    }
    for (const file of Object.keys(manifest.modules)) {
      rmSync(join(bundle, file));
      assert.throws(check);
      writeFileSync(join(bundle, file), "");
    }
    rmSync(join(bundle, "entry.mjs"));
    assert.throws(check);
    symlinkSync("b.mjs", join(bundle, "entry.mjs"));
    assert.throws(check);
  });
}

// Deploy jobs download into a staging directory. Only validated files and
// settings from the release checkout enter the CLI's Build Output directory.
import assert from "node:assert/strict";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const worker = "workers/default";
const settings = ["config.json", `${worker}/worker.config.json`];
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

export function validateOutput(source, reviewed, destination) {
  const files = [];
  function visit(relative) {
    const path = join(source, relative);
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      assert.ok(["", "workers", worker, `${worker}/assets`, `${worker}/bundle`].includes(relative)
        || relative.startsWith(`${worker}/assets/`) || relative.startsWith(`${worker}/bundle/`),
      `Unexpected directory: ${relative}`);
      for (const name of readdirSync(path)) {
        assert.ok(!name.includes("\\"), `Invalid filename: ${name}`);
        visit(relative ? `${relative}/${name}` : name);
      }
      return;
    }
    assert.ok(stat.isFile(), `Expected regular file: ${relative}`);
    assert.ok(settings.includes(relative) || relative.startsWith(`${worker}/assets/`) ||
      (relative.startsWith(`${worker}/bundle/`) && /\.(?:m?js|wasm)(?:\.map)?$/.test(relative)),
    `Unexpected deploy input: ${relative}`);
    files.push(relative);
  }
  visit("");
  for (const file of settings) {
    assert.ok(files.includes(file), `Missing ${file}`);
    assert.deepEqual(json(join(source, file)), json(join(reviewed, file)), `Deploy settings changed in ${file}`);
  }
  const root = json(join(reviewed, settings[0]));
  assert.deepEqual(root.buildContext, { isPreview: false, mode: "production" });
  const { manifest } = json(join(reviewed, settings[1]));
  assert.equal(manifest.type, "partial");
  assert.equal(manifest.mainModule, "entry.mjs");
  // The syntax highlighter on www also emits an explicit Wasm module.
  // Settings above pin its path and type. No unlisted Wasm is deployable.
  const wasm = files.filter((file) => file.startsWith(`${worker}/bundle/`) && file.endsWith(".wasm"));
  assert.deepEqual(Object.keys(manifest.modules).sort(), wasm.map((file) => file.slice(`${worker}/bundle/`.length)).sort());
  for (const module of Object.values(manifest.modules)) assert.deepEqual(module, { type: "wasm" });
  assert.ok(files.includes(`${worker}/bundle/${manifest.mainModule}`), "Missing Worker entry");
  assert.ok(files.some((file) => file.startsWith(`${worker}/assets/`)), "Missing assets");
  if (!destination) return;
  mkdirSync(dirname(destination), { recursive: true });
  mkdirSync(destination);
  for (const file of files) {
    const target = join(destination, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(settings.includes(file) ? reviewed : source, file), target);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  validateOutput(...process.argv.slice(2));
}

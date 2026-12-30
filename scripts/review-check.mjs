#!/usr/bin/env node
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const starter = join(root, "packages/nimbus-starter-source");
const site = join(root, ".generated/review-check");
rmSync(site, { recursive: true, force: true });
mkdirSync(dirname(site), { recursive: true });
cpSync(starter, site, { recursive: true, filter: (file) => !["node_modules", "dist", ".astro"].includes(basename(file)) });
symlinkSync(join(starter, "node_modules"), join(site, "node_modules"), "junction");

const page = join(site, "src/content/docs/review-check.mdx");
const read = () => readFileSync(page, "utf8");
const changeOutside = (description) => writeFileSync(page, read().replace(/^description: .*$/m, `description: ${description}`));
writeFileSync(page, "---\ntitle: Review check\ndescription: Original.\n---\n\nFirst paragraph.\n\nLast paragraph.\n");

async function until(test, message) {
  for (const end = Date.now() + 30_000; Date.now() < end; await sleep(50)) if (await test()) return;
  assert.fail(`${message}\n${read()}`);
}

process.chdir(site);
const { dev } = await import(pathToFileURL(createRequire(join(starter, "package.json")).resolve("astro")));
const server = await dev({ root: pathToFileURL(site + sep), logLevel: "error", server: { host: "127.0.0.1", port: 0 }, devToolbar: { enabled: false }, vite: { cacheDir: join(site, ".vite") } });
const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  const errors = [];
  tab.on("pageerror", (error) => errors.push(error.message));
  const url = `http://127.0.0.1:${server.address.port}/review-check/`;
  await tab.goto(url);
  await tab.locator(".nbr-pill").click();
  const paragraph = tab.locator(".nbr-pm p", { hasText: "Last paragraph" });
  await paragraph.waitFor({ timeout: 60_000 });

  let slow = [];
  const requests = [];
  await tab.route(/\/_nimbus\/review\/|\/review-check\/$/, async (route) => {
    const name = basename(new URL(route.request().url()).pathname);
    requests.push(name);
    const response = await route.fetch();
    if (slow.includes(name)) await sleep(800);
    await route.fulfill({ response });
  });
  const type = async (text) => {
    await paragraph.click();
    await paragraph.evaluate((element) => getSelection().collapse(element, element.childNodes.length));
    await tab.keyboard.type(text, { delay: 20 });
  };
  const requested = async (name, action) => {
    const seen = requests.filter((request) => request === name).length;
    await action();
    await until(() => requests.filter((request) => request === name).length > seen, `no ${name} request`);
  };
  const kept = async (text, description) => {
    await until(() => read().includes(`Last paragraph.${text}\n`), "typed text missing from the file");
    assert.ok(read().includes(`description: ${description}`), "outside change missing from the file");
    await until(async () => (await tab.locator("main").innerText()).includes(description), "outside change missing from the page");
    assert.equal((await paragraph.innerText()).trim(), `Last paragraph.${text}`);
  };

  slow = ["units"];
  await requested("units", () => changeOutside("Changed once."));
  await type(" One");
  await kept(" One", "Changed once.");
  console.log("ok: text typed while the page refreshes is kept");

  await sleep(3000);
  slow = ["apply", "review-check"];
  await requested("apply", async () => {
    await type(" two");
    changeOutside("Changed twice.");
  });
  await tab.keyboard.type(" three", { delay: 20 });
  await sleep(900);
  await tab.keyboard.type(" four", { delay: 20 });
  await kept(" One two three four", "Changed twice.");
  console.log("ok: text typed while a save merges with an outside change is kept");

  assert.deepEqual(errors, []);
  await tab.unrouteAll({ behavior: "ignoreErrors" });
} finally {
  await browser.close();
  await server.stop();
  process.chdir(root);
}
process.exit(0);

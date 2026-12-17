// Workers Builds still invokes "wrangler preview" on existing branches.
// Adapt the prebuilt output in the disposable checkout only. Never use this
// config in release jobs, where cf consumes Build Output directly.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const sha = process.env.WORKERS_CI_COMMIT_SHA;
if (!sha || !/^[a-f0-9]{40}$/.test(sha)) throw new Error("Missing Workers Builds commit SHA");
const root = ".cloudflare/output/v1/workers/default";
const config = JSON.parse(readFileSync("wrangler.preview.json", "utf8"));
const worker = JSON.parse(readFileSync(`${root}/worker.config.json`, "utf8"));
if (worker.name !== config.name || worker.manifest?.mainModule !== "entry.mjs") {
  throw new Error("Unexpected preview Worker");
}
if (config.name === "nimbus-docs") {
  writeFileSync(`${root}/assets/_nimbus-preview-sha.txt`, sha + "\n");
}
appendFileSync(`${root}/assets/_headers`, "\n/*\n  X-Robots-Tag: noindex\n");
writeFileSync("wrangler.jsonc", JSON.stringify(config, null, 2), { flag: "wx" });

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  CF_CONFIG, cfConfig,
  ASTRO_CONFIG_FILENAMES,
  alignRouteFiles,
  applyAdapterToConfig,
  sanitizeWorkerName,
  type AdapterId,
} from "@cloudflare/nimbus-docs/adapters";
import { ScaffoldError } from "../scaffold.js";

// Build output an adapter's platform writes into the project root; ignore it so
// a fresh `git init` doesn't stage it. Cloudflare's `.wrangler/` is already in
// the shipped .gitignore, so it needs nothing here.
const IGNORE_ENTRIES_BY_ADAPTER: Partial<Record<AdapterId, string[]>> = {
  cloudflare: [".cloudflare/"],
  vercel: [".vercel/"],
  netlify: [".netlify/"],
};

/**
 * Flip the scaffolded `astro.config` to server output, wire the adapter, and
 * set the route files to the modes `rendering` gives them.
 * Fail-closed: a missing marker, missing/altered `output`, or a pre-wired
 * adapter aborts the scaffold with the framework's actionable message rather
 * than shipping a half-configured project.
 *
 * Discovery follows Astro's own resolution order and supported set
 * (`ASTRO_CONFIG_FILENAMES`); `.cjs` is intentionally absent, so the ESM
 * `import` the edit inserts can never be written into a CommonJS config.
 */
export async function applyAdapter(dir: string, adapter: AdapterId, site: { docs: boolean; static?: boolean } = { docs: true }): Promise<void> {
  const configPath = ASTRO_CONFIG_FILENAMES.map((f) => join(dir, f)).find(existsSync);
  if (!configPath) {
    throw new ScaffoldError(
      `The template has no astro.config to enable server output in (looked for ${ASTRO_CONFIG_FILENAMES.join(", ")}).`,
    );
  }

  // A new server site renders its docs on request, so content negotiation and
  // agent headers work from the first deploy. Off Cloudflare that's the docs
  // collection only: generated API pages render on request only there, so an
  // API-only site keeps building them.
  const result = applyAdapterToConfig(readFileSync(configPath, "utf-8"), adapter, {
    cf: adapter === "cloudflare" ? (site.static ? "static" : "server") : undefined,
    requestRendering: site.static ? false : adapter === "cloudflare" ? true : site.docs && { collections: ["docs"] },
  });
  if (result.status !== "error" && result.requestRendering === "unresolved") {
    throw new ScaffoldError(
      "The template's Nimbus config is customized, so request rendering cannot be enabled safely.",
    );
  }
  if (result.status === "applied") writeFileSync(configPath, result.source);
  // A fresh template is never pre-wired, but treat idempotent success as success.
  if (result.status !== "error") {
    if (site.static) return;
    // The route files then say what `rendering` gives them.
    const routes = alignRouteFiles(dir);
    if (routes.skipped || routes.manual.length > 0) {
      const reason = routes.skipped ?? routes.manual.map((entry) => entry.file).join(", ");
      throw new ScaffoldError(`The template's route files couldn't be set to match \`rendering\`: ${reason}.`);
    }
    return;
  }

  throw new ScaffoldError(`Could not enable the "${adapter}" adapter: ${result.message}`);
}

export async function writeServerConfig(dir: string, adapter: AdapterId): Promise<void> {
  if (adapter === "cloudflare") {
    writeFileSync(join(dir, CF_CONFIG), cfConfig(sanitizeWorkerName(basename(dir)), true));
  }
}

/** Append an adapter's platform build-output dir to the project's .gitignore. */
export function appendAdapterIgnoreEntries(dir: string, adapter: AdapterId): void {
  const entries = IGNORE_ENTRIES_BY_ADAPTER[adapter];
  if (!entries || entries.length === 0) return;

  const gitignorePath = join(dir, ".gitignore");
  const existing = existsSync(gitignorePath) ? readFileSync(gitignorePath, "utf-8") : "";
  const present = new Set(existing.split(/\r?\n/).map((line) => line.trim()));
  const missing = entries.filter((entry) => !present.has(entry));
  if (missing.length === 0) return;

  const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
  writeFileSync(gitignorePath, existing + prefix + missing.join("\n") + "\n");
}

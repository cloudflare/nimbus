import { lstatSync } from "node:fs";
import { join } from "node:path";

export const CF_CONFIG = "cloudflare.config.ts";
export const CF_GUIDE = "https://nimbus-docs.com/deploy/cloudflare/#move-from-wrangler-to-cf";
export const CF_PINS = { cf: "1.1.0", astro: "7.5.1", adapter: "15.0.0" };
export const CF_SCRIPTS = {
  build: "cf build",
  "prepreview:cf": "cf build",
  "preview:cf": "astro preview",
  predeploy: "astro check",
  deploy: "cf deploy",
};

export function cloudflareProject(root: string) {
  const cf = Boolean(lstatSync(join(root, CF_CONFIG), { throwIfNoEntry: false }));
  const wrangler = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"].filter((file) =>
    lstatSync(join(root, file), { throwIfNoEntry: false }),
  );
  const conflict = wrangler.length > 1 || (cf && wrangler.length > 0);
  const paths = [...(cf ? [CF_CONFIG] : []), ...wrangler];
  return {
    cf,
    wrangler: wrangler.length > 0,
    warning: conflict
      ? `Found ${paths.join(" and ")}. Choose a config explicitly and finish verifying your deployment before removing obsolete files. Nimbus skips automatic provider edits. ${CF_GUIDE}`
      : undefined,
  };
}

export function cfNodeError(version = process.versions.node): string | undefined {
  const [major, minor, patch] = version.split(".").map(Number);
  if ((major === 22 && (minor! > 23 || (minor === 23 && patch! >= 4))) || (major === 24 && minor! >= 22) ||
      (major === 26 && minor! >= 12)) return;
  return `Cloudflare CLI requires Node ^22.23.4, ^24.22.0 or ^26.12.0. Switch from ${version} to Node 24.22.0 and rerun the command.`;
}

// workerd date from the locked adapter runtime. Scaffolding also works offline.
export function cfDate(today = new Date(), runtime = "5.20261208.1"): string {
  const date = /^\d+\.(\d{4})(\d{2})(\d{2})\./.exec(runtime);
  const supported = date ? date.slice(1).join("-") : "2026-10-09";
  return [today.toISOString().slice(0, 10), supported].sort()[0]!;
}

export function cfConfig(name: string, server: boolean, date = cfDate()): string {
  return `import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: ${JSON.stringify(name)},
    compatibilityDate: "${date}",
${server ? '    compatibilityFlags: ["nodejs_compat"],\n' : ''}    assets: { notFoundHandling: "${server ? "none" : "404-page"}" },
  },
});
`;
}

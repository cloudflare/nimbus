import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CF_PINS, CF_SCRIPTS, ADAPTER_RECIPES, type AdapterId } from "@cloudflare/nimbus-docs/adapters";

interface PackageJson {
  name?: string;
  version?: string;
  private?: boolean;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

type UpdateOptions = { name: string } & (
  | { output: "static"; deploy: "cloudflare" | "other" }
  | { output: "server"; adapter: AdapterId }
);

export async function updatePackageJson(
  targetDir: string,
  options: UpdateOptions,
): Promise<void> {
  const pkgPath = join(targetDir, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf-8")) as PackageJson;

  pkg.name = sanitizePackageName(options.name);
  pkg.version = "0.0.1";
  // A scaffolded docs site is an application, not a publishable package.
  // Keep `private: true` so an accidental `npm publish` is refused.
  pkg.private = true;

  // Adapter 15 writes Build Output even for static sites. Keep prerendering
  // on Node so the Sätteri WASI implementation stays out of the Worker.
  if ((options.output === "static" ? options.deploy : options.adapter) === "cloudflare") {
    pkg.dependencies ??= {};
    pkg.dependencies.astro = CF_PINS.astro;
    pkg.dependencies["@astrojs/cloudflare"] = CF_PINS.adapter;
    pkg.devDependencies ??= {};
    pkg.devDependencies.cf = CF_PINS.cf;
    pkg.scripts = { ...pkg.scripts, ...CF_SCRIPTS };
  } else if (options.output === "server") {
    const recipe = ADAPTER_RECIPES[options.adapter];
    pkg.dependencies ??= {};
    // Server output needs the adapter at runtime — `dependencies`, not `dev`.
    for (const spec of [recipe.installSpec, ...recipe.extraDeps]) {
      const { name, range } = splitSpec(spec);
      pkg.dependencies[name] = range;
    }

    if (options.adapter === "node") {
      pkg.scripts ??= {};
      pkg.scripts.start = "node ./dist/server/entry.mjs";
    }

  }

  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
}

// `@scope/pkg@range` → { name: "@scope/pkg", range } (a leading `@` scope isn't
// a version separator). Mirrors the CLI installer's `depName` split.
function splitSpec(spec: string): { name: string; range: string } {
  const at = spec.lastIndexOf("@");
  if (at > 0) return { name: spec.slice(0, at), range: spec.slice(at + 1) };
  return { name: spec, range: "*" };
}

function sanitizePackageName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[._]/, "")
    .slice(0, 214);
}

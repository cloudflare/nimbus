import { basename, join } from "node:path";
import { existsSync, writeFileSync } from "node:fs";
import {
  CF_CONFIG, cfConfig, sanitizeWorkerName, declineBuildScript as declinePnpmBuildScript,
} from "@cloudflare/nimbus-docs/adapters";
import { applyAdapter, appendAdapterIgnoreEntries } from "./adapter.js";

// Static Cloudflare sites still need the adapter to produce Build Output.
// Other hosts continue to receive plain Astro assets.
export async function applyDeployTarget(dir: string, target: "cloudflare" | "other"): Promise<void> {
  if (target !== "cloudflare") return;
  await applyAdapter(dir, "cloudflare", { docs: true, static: true });
  writeFileSync(join(dir, CF_CONFIG), cfConfig(sanitizeWorkerName(basename(dir)), false));
  appendAdapterIgnoreEntries(dir, "cloudflare");
  declineBuildScript(dir, "workerd");
}

/**
 * Decline `<name>`'s build script in the generated pnpm-workspace.yaml (pnpm 11
 * `allowBuilds`, pnpm 10 `ignoredBuiltDependencies`). No-op if the file is
 * absent; `nimbus-docs add adapter-cloudflare` does the same for later installs.
 */
export function declineBuildScript(dir: string, name: string): void {
  const wsPath = join(dir, "pnpm-workspace.yaml");
  if (existsSync(wsPath)) declinePnpmBuildScript(wsPath, name);
}

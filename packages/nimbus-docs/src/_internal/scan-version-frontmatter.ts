/**
 * Walk every version-collection directory and extract the frontmatter
 * fields the alternates table needs (`slug`, `previousSlug`, `draft`).
 *
 * Runs at `astro:config:setup` — before Astro's content layer is
 * initialized, so we can't use `getCollection()`. Walks the filesystem
 * directly, slices the YAML frontmatter from each MDX/MD file, and
 * pulls the fields we care about. Same "never execute user code"
 * posture as `parse-content-collections.ts` and `parse-components-registry.ts`.
 *
 * Returns one `VersionEntryInput` per visible entry across the
 * versioned-docs collections. Drafts (frontmatter `draft: true`) are
 * filtered. Consumers feed this into `buildVersionAlternates()`.
 */

import fs from "node:fs/promises";
import path from "node:path";

import { parse as parseYaml } from "yaml";

import { canonicalSlug } from "./astro-slug.js";
import { walkFiles } from "./fs-walk.js";
import type { ResolvedVersions } from "../types.js";
import type { VersionEntryInput } from "./version-alternates.js";

const PRIMARY_COLLECTION = "docs";
const EXTENSIONS = new Set([".mdx", ".md"]);

export interface ScanOptions {
  /** Absolute path to the project root (`fileURLToPath(astroConfig.root)`). */
  projectRoot: string;
  /** Resolved versioning manifest. */
  versions: ResolvedVersions;
}

export async function scanVersionFrontmatter(
  options: ScanOptions,
): Promise<VersionEntryInput[]> {
  const { projectRoot, versions } = options;
  const out: VersionEntryInput[] = [];

  // Primary collection's directory: src/content/docs/.
  // Version collections: src/content/docs-<slug>/.
  const collectionsToScan: { collection: string; dir: string }[] = [
    { collection: PRIMARY_COLLECTION, dir: path.join(projectRoot, "src/content/docs") },
    ...versions.others.map((slug) => ({
      collection: `docs-${slug}`,
      dir: path.join(projectRoot, `src/content/docs-${slug}`),
    })),
  ];

  for (const { collection, dir } of collectionsToScan) {
    const files = await walk(dir);
    for (const file of files) {
      let source: string;
      try {
        source = await fs.readFile(file, "utf8");
      } catch {
        continue;
      }
      const front = extractFrontmatter(source);
      if (front === null) continue;
      const { draft, slug, previousSlug } = parseVersionFields(front);
      if (draft) continue;

      // Astro's glob loader uses a frontmatter `slug` as the entry ID.
      const id = slug ?? idFromPath(dir, file);
      out.push({ collection, id, previousSlug });
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const { abs } of walkFiles(dir, { extensions: [...EXTENSIONS] })) {
    out.push(abs);
  }
  return out;
}

/**
 * Slice the YAML frontmatter block from a source file. Returns the body
 * between the leading `---` and the closing `---` (without the markers),
 * or `null` if no frontmatter is present.
 *
 * Matches the same convention Astro's content layer enforces — leading
 * `---\n`, closing `\n---\n` (or `\n---` at EOF).
 */
function extractFrontmatter(source: string): string | null {
  if (!source.startsWith("---")) return null;
  // First line must be exactly `---` (or `---\r`).
  const afterFirstMarker = source.indexOf("\n");
  if (afterFirstMarker === -1) return null;
  const firstLine = source.slice(0, afterFirstMarker).trim();
  if (firstLine !== "---") return null;

  const rest = source.slice(afterFirstMarker + 1);
  // Look for a line that's just `---` (start-of-line, optional trailing CR).
  const closingMatch = rest.match(/(^|\n)---\s*(\n|$)/);
  if (!closingMatch || closingMatch.index === undefined) return null;
  // closingMatch.index is the start of the `\n---` (or the leading
  // newline before it). Slice up to it.
  return rest.slice(0, closingMatch.index);
}

/**
 * A file's frontmatter `slug`, which Astro's glob loader uses as the entry
 * ID in place of the path.
 */
export function frontmatterSlug(source: string): string | undefined {
  const front = extractFrontmatter(source);
  return front === null ? undefined : parseVersionFields(front).slug;
}

function parseVersionFields(front: string): {
  slug?: string;
  draft?: boolean;
  previousSlug?: string | string[];
} {
  // Most pages don't override any of these fields. Only parse candidates.
  if (!/\b(?:slug|draft|previousSlug)\b/.test(front)) return {};
  let fields: Record<string, unknown>;
  try {
    fields = parseYaml(front) ?? {};
  } catch {
    // Leave malformed frontmatter diagnostics to Astro's content layer.
    return {};
  }

  const { slug, draft, previousSlug } = fields;
  return {
    slug: typeof slug === "string" && slug.length > 0 ? slug : undefined,
    draft: draft === true,
    previousSlug: withoutIndexSuffix(previousSlug),
  };
}

// Astro drops a nested `/index`, so `guides/index` names the entry `guides`.
function withoutIndexSuffix(value: unknown): string | string[] | undefined {
  const strip = (slug: string) => slug.replace(/\/index$/, "");
  if (typeof value === "string") return strip(value);
  if (Array.isArray(value) && value.every((slug) => typeof slug === "string")) {
    return value.map(strip);
  }
  return undefined;
}

/**
 * Compute the Astro entry id from a file's absolute path, relative to the
 * collection directory, as Astro's glob loader does: each segment slugified
 * (which drops dots and lowercases) and a nested `/index` dropped.
 *
 * Examples:
 *   - <dir>/index.mdx           → "index"
 *   - <dir>/foo.mdx             → "foo"
 *   - <dir>/guides/setup.mdx    → "guides/setup"
 *   - <dir>/guides/index.mdx    → "guides"
 *   - <dir>/1.2.3/Setup.mdx     → "123/setup"
 */
function idFromPath(collectionDir: string, filePath: string): string {
  const rel = path.relative(collectionDir, filePath);
  const noExt = rel.replace(/\.(mdx|md)$/, "");
  // Normalise path separators for cross-platform stability.
  return canonicalSlug(noExt.split(path.sep).join("/")) || "index";
}

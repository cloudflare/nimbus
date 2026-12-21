/**
 * Config validation.
 *
 * Errors target content authors, not framework developers.
 * Astro 7 ships Zod v4 via `astro/zod` — single `error` field, not v3 patterns.
 */

import { z } from "astro/zod";
import type { NimbusConfig } from "../types.js";
import { withStrictKeys, reportUnknownKeys } from "./strict-keys.js";
import { prefixEntryFault, routeSlugFault } from "./api/route-policy.js";
import { GENERATED_SAMPLE_LANGS } from "./api/samples.js";
import { originPatternProblem } from "./try-it/config.js";
import { parseReviewShortcut } from "./review/shortcut.js";
import {
  displayUrl,
  integrityHex,
  isCommitRef,
  isSpecFromSource,
  isUrlSource,
  normalizeSourcePath,
  redactRepo,
  repoCredentialFault,
  urlSourceFault,
} from "./source-repo.js";

// `new URL("https:example.com")` does NOT throw (protocol `https:`, host
// `example.com`), so a bare `.url()`/`new URL()` check waves through a missing
// `//`. Require the `://` authority and an http(s) scheme with a host so a
// typo can't silently ship a broken canonical origin.
export function isAbsoluteHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && u.host.length > 0;
  } catch {
    return false;
  }
}

// Head elements: full set valid as direct children of `<head>`. Mirrors the
// frontmatter `head` schema in `schemas.ts` and the `HeadElement` type
// surface — the three sources need to agree so a tag accepted in
// frontmatter doesn't trip config validation (or vice versa).
const headElementSchema = z.object({
  tag: z.enum(["meta", "link", "script", "style", "title", "noscript", "base"], {
    error:
      'head element "tag" must be one of: meta, link, script, style, title, noscript, base',
  }),
  attrs: z.record(z.string(), z.string()).default({}),
  content: z.string().optional(),
});

/**
 * Removed/renamed keys in the `features` sub-object. Each maps to the
 * back-half of a sentence — the parent error message prepends
 * `features sub-key "<name>" ` automatically.
 */
const REMOVED_FEATURE_KEYS: Record<string, string> = {
  toc:
    'was renamed to "tableOfContents". Replace `features: { toc: false }` with `features: { tableOfContents: false }`.',
  pagination:
    "was removed. To hide pagination site-wide, remove `<Pagination />` from `src/layouts/DocsLayout.astro` (it is user-owned).",
  editLinks:
    "was removed. To hide edit links site-wide, omit `editPattern` from the config — the default is null, which produces no edit URLs. Setting `github` alone does not enable edit links.",
  search:
    "moved to the top-level `search` field on the config. Replace `features: { search: false }` with `search: false`.",
};

// Narrow features schema: only kill switches for chrome that's hard to
// hide via user-side edits alone (the sidebar threads through layout +
// header + mobile dialog; the TOC has its own column the layout sets up).
// Both default to `true`. Per-page frontmatter (sidebar/tableOfContents)
// can override in the "off" direction via AND-merge in the route.
const featuresSchema = withStrictKeys(
  z.object({
    sidebar: z.boolean().default(true),
    tableOfContents: z.boolean().default(true),
  }),
  {
    removedKeys: REMOVED_FEATURE_KEYS,
    contextLabel: "features sub-key",
  },
).default({ sidebar: true, tableOfContents: true });

const searchSchema = z
  .union([
    z.literal(false),
    z.object({
      provider: z.enum(["pagefind", "custom"]).default("pagefind"),
    }),
  ])
  .optional();

const renderingModeSchema = z.enum(["build", "request"], {
  error: 'rendering mode must be either "build" or "request"',
});

const renderingSchema = withStrictKeys(
  z.object({
    default: renderingModeSchema.optional(),
    collections: z
      .record(
        z.string().min(1, {
          message: "rendering collection names must not be empty",
        }),
        renderingModeSchema,
      )
      .optional(),
  }),
  { removedKeys: {}, contextLabel: "rendering sub-key" },
).optional();

// Sidebar items are intentionally loose — the sidebar builder accepts the
// shapes documented in types.ts; tightening here adds friction for users
// without catching real errors that the builder doesn't already catch.
const sidebarSchema = z
  .object({
    items: z.array(z.unknown()).optional(),
    scope: z.enum(["full", "section"]).default("full"),
    indexDisplay: z.enum(["header-link", "overview-leaf"]).optional(),
  })
  .passthrough()
  .optional();

// Versioning manifest. Shape validation only. Cross-checking that each
// `others[i]` actually corresponds to a registered `docs-<i>` collection
// happens at integration setup time in `integration.ts` where the parsed
// collections list is available.
//
// Rules enforced here:
//   - `current` is a non-empty string.
//   - `others` are non-empty strings, no duplicates.
//   - `deprecated` ⊆ `others`.
//   - `hidden` ⊆ `others`.
//   - `current` not present in `others` (a version is either current or older,
//     never both).
const versionSlugSchema = z
  .string({ error: '"versions" entries must be strings' })
  .min(1, { message: 'Empty string is not a valid version slug' });

const versionsSchema = z
  .object({
    current: versionSlugSchema,
    others: z.array(versionSlugSchema).default([]),
    deprecated: z.array(versionSlugSchema).default([]),
    hidden: z.array(versionSlugSchema).default([]),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.others.forEach((slug, i) => {
      if (seen.has(slug)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate version slug "${slug}" in "others"`,
          path: ["others", i],
        });
      }
      seen.add(slug);
    });
    if (v.others.includes(v.current)) {
      ctx.addIssue({
        code: "custom",
        message:
          `"current" (${JSON.stringify(v.current)}) must not also appear in "others". ` +
          `The current version lives in the primary \`docs\` collection; ` +
          `entries in "others" describe older versions stored in \`docs-<slug>\` collections.`,
        path: ["current"],
      });
    }
    for (const [i, slug] of v.deprecated.entries()) {
      if (!v.others.includes(slug)) {
        ctx.addIssue({
          code: "custom",
          message:
            `"deprecated" entry ${JSON.stringify(slug)} is not in "others". ` +
            `Every deprecated version must also be listed in "others".`,
          path: ["deprecated", i],
        });
      }
    }
    for (const [i, slug] of v.hidden.entries()) {
      if (!v.others.includes(slug)) {
        ctx.addIssue({
          code: "custom",
          message:
            `"hidden" entry ${JSON.stringify(slug)} is not in "others". ` +
            `Every hidden version must also be listed in "others".`,
          path: ["hidden", i],
        });
      }
    }
  })
  .optional();

/**
 * Removed top-level config keys. Hits emit a friendly migration message
 * instead of being silently dropped.
 */
const REMOVED_CONFIG_KEYS: Record<string, string> = {
  gated:
    "was withdrawn from the server-output foundation — it did not hold as a confidentiality boundary. To keep a page out of the build, move it out of a routed content collection.",
  logo:
    'was removed. The header now renders `config.title` as text. To use a logo image, edit `src/components/Header.astro` and drop in an <img> or <svg>.',
  footer:
    "was removed. The starter no longer ships a default `Footer.astro`. To add one, create your own component and render it in `src/layouts/DocsLayout.astro`.",
};

const specSourceSchema = z.union(
  [z.string().min(1), z.record(z.string(), z.unknown())],
  {
    error:
      '"api[].spec" must be a local file path (string), { source, path } naming a content source ({ source } for a URL source), or an inline OpenAPI object. To read a spec from a URL, declare it in "sources" as { url }',
  },
);

// Content sources: `sources: { <name>: { repo, ref, path, editPattern } }`.
// The name is a cache folder; `ref` is a full commit (reproducible) or a
// branch or tag name; `path` is a folder inside the repository. `repo` never
// carries a credential, and no message echoes one.
const SOURCE_NAME = /^[a-z0-9-]+$/;
const ABBREVIATED_COMMIT = /^[0-9a-f]{7,39}$/i;
const contentSourceShape = {
  repo: z
    .string({ error: '"sources.<name>.repo" must be a string: an https or ssh URL, or a local path, that `git clone` accepts' })
    .min(1, '"sources.<name>.repo" must not be empty')
    .superRefine((repo, ctx) => {
      if (repo.startsWith("-")) {
        ctx.addIssue({ code: "custom", message: '"sources.<name>.repo" must not start with "-" (git would read it as an option)' });
        return;
      }
      const fault = repoCredentialFault(repo);
      if (fault) {
        ctx.addIssue({
          code: "custom",
          message:
            `"sources.<name>.repo" ${fault} (${redactRepo(repo)}). Nimbus never takes a credential in repo: give it to git instead, ` +
            "through a credential helper, an SSH key, or http.<url>.extraHeader set with GIT_CONFIG_COUNT/GIT_CONFIG_KEY_0/GIT_CONFIG_VALUE_0 in CI",
        });
      }
    }),
  ref: z
    .string({ error: '"sources.<name>.ref" must be a string: a 40-character commit, or a branch or tag name' })
    .superRefine((ref, ctx) => {
      const fault = !ref
        ? "must not be empty"
        : isCommitRef(ref)
          ? undefined
          : ABBREVIATED_COMMIT.test(ref)
            ? `looks like an abbreviated commit. Use the full 40-character commit (\`git rev-parse ${ref}\`) so the build is reproducible`
            : /^[0-9A-F]{40}$/.test(ref)
              ? "must be a lowercase 40-character commit"
              : /^-|[\s~^:?*[\\]|\.\.|@\{|\.lock$|\/$|^\/|\/\//.test(ref)
                ? "must be a 40-character commit or a branch or tag name git accepts"
                : undefined;
      if (fault) ctx.addIssue({ code: "custom", message: `"sources.<name>.ref" ${fault}` });
    }),
  path: z
    .string({ error: '"sources.<name>.path" must be a string: a folder inside the repository, or "" for the whole repository' })
    .default("")
    .superRefine((value, ctx) => {
      const fault = /^[A-Za-z]:|^[\\/]/.test(value)
        ? "must be relative to the repository root"
        : value.split(/[\\/]/).includes("..")
          ? 'must not contain a ".." segment'
          : undefined;
      if (fault) ctx.addIssue({ code: "custom", message: `"sources.<name>.path" ${fault}` });
    })
    .transform((value) => normalizeSourcePath(value)),
  // The same rule as the site's `editPattern`: without `{path}` every page of
  // the source would link to the same place.
  editPattern: z
    .string({ error: '"sources.<name>.editPattern" must be a string with the "{path}" placeholder, e.g. "https://github.com/acme/sdk/edit/{ref}/{path}"' })
    .optional()
    .refine((value) => value === undefined || value.includes("{path}"), {
      message:
        '"sources.<name>.editPattern" must contain the "{path}" placeholder, which is replaced with the file\'s path inside the repository ' +
        '("{ref}" is replaced with the configured ref). Example: "https://github.com/acme/sdk/edit/{ref}/{path}"',
    }),
};
const contentSourceKeys = new Set(Object.keys(contentSourceShape));
const contentSourceSchema = z
  .object(contentSourceShape)
  .passthrough()
  .superRefine((source, ctx) => {
    reportUnknownKeys(source, ctx, contentSourceKeys, {
      removedKeys: {},
      contextLabel: "sources field",
      unknownHint: () => 'Valid keys are "repo", "ref", "path", and "editPattern".',
    });
  });
// A URL source: `{ url, integrity }`, one file an api spec reads.
const urlSourceShape = {
  url: z
    .string({ error: '"sources.<name>.url" must be a string: the https URL of the file' })
    .superRefine((url, ctx) => {
      const fault = urlSourceFault(url);
      if (fault) ctx.addIssue({ code: "custom", message: `"sources.<name>.url" ${fault} (${displayUrl(url)})` });
    }),
  integrity: z
    .string({ error: '"sources.<name>.integrity" must be a string: "sha256-<base64>"' })
    .optional()
    .refine((value) => value === undefined || integrityHex(value) !== undefined, {
      message: '"sources.<name>.integrity" must be "sha256-<base64>", the file\'s SHA-256 in the Subresource Integrity format',
    }),
};
const urlSourceKeys = new Set(Object.keys(urlSourceShape));
const urlSourceSchema = z
  .object(urlSourceShape)
  .passthrough()
  .superRefine((source, ctx) => {
    reportUnknownKeys(source, ctx, urlSourceKeys, {
      removedKeys: {},
      contextLabel: "sources field",
      unknownHint: () => 'A URL source takes "url" and "integrity"; a git source takes "repo", "ref", "path", and "editPattern".',
    });
  });
// An entry with `url` is a URL source; any other is a git source.
const sourceEntrySchema = z.unknown().transform((value, ctx) => {
  const result = (isUrlSource(value) ? urlSourceSchema : contentSourceSchema).safeParse(value);
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    ctx.addIssue({ code: "custom", message: issue.message, path: issue.path.filter((p) => typeof p !== "symbol") });
  }
  return z.NEVER;
});
const sourcesSchema = z
  .record(z.string(), sourceEntrySchema, {
    error: '"sources" must be an object of { repo, ref, path } or { url, integrity } entries keyed by source name',
  })
  .optional()
  .superRefine((sources, ctx) => {
    for (const name of Object.keys(sources ?? {})) {
      if (!SOURCE_NAME.test(name)) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: `source name "${name}" must be lowercase letters, digits, and dashes only (it becomes the cache folder .nimbus/sources/${name}/)`,
        });
      }
    }
  });

interface ConfigIssue {
  path: (string | number)[];
  message: string;
}

/**
 * A spec read through a source names a declared source and a file inside
 * the source's `path` (the sparse checkout holds nothing else). Separate
 * from the schema so `check` can defer it when `sources` is computed.
 */
function sourceSpecIssues(data: unknown): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const shaped = data as {
    api?: { collection?: string; spec?: unknown; versions?: { spec?: unknown }[] }[];
    sources?: Record<string, { path?: string; url?: unknown }>;
  };
  if (!Array.isArray(shaped?.api)) return issues;
  shaped.api.forEach((entry, i) => {
    if (!entry || typeof entry !== "object") return;
    const holders: { spec?: unknown; path: (string | number)[] }[] = Array.isArray(entry.versions)
      ? entry.versions.map((version, vi) => ({ spec: version?.spec, path: ["api", i, "versions", vi, "spec"] }))
      : [{ spec: entry.spec, path: ["api", i, "spec"] }];
    for (const holder of holders) {
      if (!isSpecFromSource(holder.spec)) continue;
      const { source, path: specPath } = holder.spec as { source: string; path?: unknown };
      const declared = shaped.sources?.[source];
      const names = Object.keys(shaped.sources ?? {});
      if (!declared) {
        issues.push({
          path: [...holder.path, "source"],
          message:
            `api collection "${entry.collection}" reads its spec from source "${source}", which "sources" doesn't declare` +
            (names.length
              ? `. Declared: ${names.map((name) => `"${name}"`).join(", ")}`
              : `. Add sources: { "${source}": { repo, ref, path } } to the config`),
        });
        continue;
      }
      if (isUrlSource(declared)) {
        // A URL source is the file itself.
        if (specPath !== undefined) {
          issues.push({
            path: [...holder.path, "path"],
            message: `api collection "${entry.collection}" reads source "${source}", a URL source, which is one file. Remove path`,
          });
        }
        continue;
      }
      if (typeof specPath !== "string" || !normalizeSourcePath(specPath)) {
        issues.push({
          path: [...holder.path, "path"],
          message: `api collection "${entry.collection}" reads its spec from source "${source}" but names no file. Set path to the spec's path inside the repository, e.g. "openapi.json"`,
        });
        continue;
      }
      const normalized = normalizeSourcePath(specPath);
      const folder = normalizeSourcePath(declared.path);
      if (normalized.split("/").includes("..")) {
        issues.push({
          path: [...holder.path, "path"],
          message: `api collection "${entry.collection}": spec path "${specPath}" must not contain a ".." segment`,
        });
      } else if (folder && normalized !== folder && !normalized.startsWith(`${folder}/`)) {
        issues.push({
          path: [...holder.path, "path"],
          message:
            `api collection "${entry.collection}" reads "${normalized}" from source "${source}", but that source checks out only "${folder}/". ` +
            `Widen sources.${source}.path to a folder that contains the spec, or set it to "" for the whole repository`,
        });
      }
    }
  });
  return issues;
}

/**
 * Version ids that would shadow a top-level page slug within a family
 * (`/<collection>/<version>` collides with `/<collection>/schemas/...` etc.).
 * The engine emits `tags/`, `schemas/`, `webhooks/`, and reserves `changelog`
 * and `errors` — a version may not claim any of them. Operation- and tag-level
 * collisions are caught post-parse (build time), where the slug set is known.
 */
const RESERVED_VERSION_IDS = new Set([
  "schemas",
  "tags",
  "webhooks",
  "changelog",
  "errors",
  // The default-root store id; a version named `index` would clobber it.
  "index",
]);

// Route convention policy. `convention` names a frozen rule set;
// `stripPathPrefixes` entries and `operations` override targets are validated
// against the same syntactic grammars the engine enforces at mint time
// (single source of truth in `api/route-policy.ts`), so config-time and
// build-time can never disagree.
const routePolicyShape = {
  convention: z.enum(["resource-action-v1", "resource-action-v2"], {
    error: '"api[].routes.convention" must be "resource-action-v1" or "resource-action-v2"',
  }),
  stripPathPrefixes: z.array(z.string()).optional(),
  operations: z.record(z.string(), z.string()).optional(),
  sections: z
    .enum(["flat", "hierarchical"], {
      error: '"api[].routes.sections" must be "flat" or "hierarchical"',
    })
    .optional(),
  tagSegments: z.record(z.string(), z.string()).optional(),
};
const routePolicyKeys = new Set(Object.keys(routePolicyShape));
const routePolicySchema = z
  .object(routePolicyShape)
  .passthrough()
  .superRefine((policy, ctx) => {
    reportUnknownKeys(policy, ctx, routePolicyKeys, {
      removedKeys: {},
      contextLabel: "api routes field",
      unknownHint: () =>
        'Valid keys are "convention", "stripPathPrefixes", "operations", "sections", and "tagSegments".',
    });
    if (policy.convention === "resource-action-v1") {
      for (const field of ["sections", "tagSegments"] as const) {
        if (policy[field] === undefined || policy[field] === "flat") continue;
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `"${field}" needs "resource-action-v2"; "resource-action-v1" keeps its tags/ URLs.`,
        });
      }
    }
    for (const [tag, segment] of Object.entries(policy.tagSegments ?? {})) {
      const fault = segment.includes("/") ? "has a '/', but a tag segment is one path segment" : routeSlugFault(segment);
      if (fault) {
        ctx.addIssue({
          code: "custom",
          path: ["tagSegments", tag],
          message: `tag segment for "${tag}" → "${segment}" ${fault}`,
        });
      }
    }
    (policy.stripPathPrefixes ?? []).forEach((entry, i) => {
      const fault = prefixEntryFault(entry);
      if (fault) {
        ctx.addIssue({
          code: "custom",
          path: ["stripPathPrefixes", i],
          message: `stripPathPrefixes entry "${entry}" ${fault}`,
        });
      }
    });
    for (const [operationId, slug] of Object.entries(policy.operations ?? {})) {
      const fault = routeSlugFault(slug);
      if (fault) {
        ctx.addIssue({
          code: "custom",
          path: ["operations", operationId],
          message: `route override for operationId "${operationId}" → "${slug}" ${fault}`,
        });
      }
    }
  });

const sampleLangList = GENERATED_SAMPLE_LANGS.map((l) => `"${l}"`).join(", ");
const samplesShape = {
  generate: z
    .array(
      z.enum(GENERATED_SAMPLE_LANGS, {
        error: `"api[].samples.generate" entries must be one of ${sampleLangList}`,
      }),
    )
    .optional(),
  keepGenerated: z
    .array(
      z.enum(GENERATED_SAMPLE_LANGS, {
        error: `"api[].samples.keepGenerated" entries must be one of ${sampleLangList}`,
      }),
    )
    .optional(),
};
const samplesKeys = new Set(Object.keys(samplesShape));
const samplesSchema = z
  .object(samplesShape)
  .passthrough()
  .superRefine((samples, ctx) => {
    reportUnknownKeys(samples, ctx, samplesKeys, {
      removedKeys: {},
      contextLabel: "api samples field",
      unknownHint: () => 'Valid keys are "generate" and "keepGenerated".',
    });
    const { generate, keepGenerated } = samples;
    for (const lang of generate ? (keepGenerated ?? []) : []) {
      if (!generate!.includes(lang)) {
        ctx.addIssue({
          code: "custom",
          path: ["keepGenerated"],
          message: `"api[].samples.keepGenerated" lists "${lang}", which "api[].samples.generate" doesn't include`,
        });
      }
    }
  });

const positive = (path: string) =>
  z.number({ error: `"${path}" must be a number` }).positive({ error: `"${path}" must be above 0` }).optional();
const tryItShape = {
  servers: z.enum(["spec", "editable"], { error: '"api[].tryIt.servers" must be "spec" or "editable"' }).optional(),
  credentials: z.enum(["omit", "include"], { error: '"api[].tryIt.credentials" must be "omit" or "include"' }).optional(),
  testKey: z
    .string({ error: '"api[].tryIt.testKey" must be a string' })
    .regex(/^[\x21-\x7e]+$/, { error: '"api[].tryIt.testKey" must be printable ASCII with no spaces' })
    .optional(),
  limits: z
    .object({
      timeout: positive("api[].tryIt.limits.timeout"),
      responseBytes: positive("api[].tryIt.limits.responseBytes"),
      uploadBytes: positive("api[].tryIt.limits.uploadBytes"),
    })
    .strict()
    .optional(),
  proxy: z
    .union([
      z.boolean(),
      z
        .object({
          extraOrigins: z
            .array(z.string({ error: '"api[].tryIt.proxy.extraOrigins" entries must be strings' }))
            .superRefine((origins, ctx) => {
              origins.forEach((origin, i) => {
                const problem = originPatternProblem(origin);
                if (problem) {
                  ctx.addIssue({ code: "custom", path: [i], message: `"api[].tryIt.proxy.extraOrigins" has "${origin}": ${problem}` });
                }
              });
            })
            .optional(),
        })
        .strict(),
    ], { error: '"api[].tryIt.proxy" must be a boolean or { extraOrigins }' })
    .optional(),
};
const tryItSchema = z.union([
  z.boolean(),
  z.object(tryItShape).strict(),
], { error: '"api[].tryIt" must be a boolean or an object' });

// An `x-*` specification extension name, as OpenAPI defines them; `x-nimbus-*`
// is Nimbus's own.
const extensionsSchema = (path: string) =>
  z
    .array(z.string({ error: `"${path}" entries must be strings` }))
    .superRefine((names, ctx) => {
      const seen = new Set<string>();
      names.forEach((name, i) => {
        const fault = !/^x-[A-Za-z0-9._-]+$/.test(name)
          ? "must start with \"x-\" followed by letters, digits, \".\", \"_\", or \"-\""
          : /^x-nimbus-/i.test(name)
            ? "is reserved: x-nimbus-* fields are Nimbus's own"
            : seen.has(name)
              ? "is listed twice"
              : undefined;
        seen.add(name);
        if (fault) ctx.addIssue({ code: "custom", path: [i], message: `"${path}" entry "${name}" ${fault}` });
      });
    });

const apiVersionSpecShape = {
  version: z
    .string({ error: '"api[].versions[].version" must be a non-empty string' })
    .min(1, '"api[].versions[].version" must be a non-empty string')
    .regex(
      /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/,
      '"api[].versions[].version" must use lowercase letters, digits, dots, and dashes, and start and end with a letter or digit (it becomes a URL segment, a directory name, and a version query value)',
    ),
  spec: specSourceSchema,
  default: z.boolean().optional(),
  status: z.enum(["ga", "beta", "deprecated"]).optional(),
  hidden: z.boolean().optional(),
  label: z.string().optional(),
  publishSpec: z
    .boolean({ error: '"api[].versions[].publishSpec" must be a boolean' })
    .optional(),
  extensions: extensionsSchema("api[].versions[].extensions").optional(),
  routes: routePolicySchema.optional(),
};
const apiVersionSpecKeys = new Set(Object.keys(apiVersionSpecShape));
const apiVersionSpecSchema = z
  .object(apiVersionSpecShape)
  .passthrough()
  .superRefine((version, ctx) => {
    reportUnknownKeys(version, ctx, apiVersionSpecKeys, {
      removedKeys: {},
      contextLabel: "api version field",
    });
  });

const RESERVED_COLLECTION_NAMES = new Set(["docs", "partials", "nimbus-api"]);

const apiSpecShape = {
  collection: z
    .string({ error: '"api[].collection" must be a non-empty string' })
    .min(1, '"api[].collection" must be a non-empty string')
    .regex(
      /^[a-z0-9-]+$/,
      '"api[].collection" must be lowercase letters, digits, and dashes only (it becomes the URL prefix and the coordinate namespace)',
    )
    .refine((c) => !RESERVED_COLLECTION_NAMES.has(c), {
      error:
        '"api[].collection" must not be "docs", "partials", or "nimbus-api" — "docs"/"partials" are the built-in content collections, and "/nimbus-api" is reserved for the published coordinate manifest; each would collide',
    }),
  spec: specSourceSchema.optional(),
  label: z.string().optional(),
  versions: z.array(apiVersionSpecSchema).optional(),
  versionUrl: z
    .discriminatedUnion(
      "in",
      [
        z
          .object({
            in: z.literal("path"),
            param: z
              .never({
                error:
                  '"api[].versionUrl.param" names a query parameter, so it needs versionUrl: { in: "query" }',
              })
              .optional(),
          })
          .strict(),
        z
          .object({
            in: z.literal("query"),
            param: z
              .string({ error: '"api[].versionUrl.param" must be a string' })
              .regex(/^[a-z][a-z0-9_-]*$/, {
                error:
                  '"api[].versionUrl.param" must start with a lowercase letter and use only lowercase letters, digits, "-", and "_" (it becomes a query parameter name)',
              })
              .optional(),
          })
          .strict(),
      ],
      {
        error:
          '"api[].versionUrl" must be { in: "path" } or { in: "query", param?: string }',
      },
    )
    .optional(),
  // 0.17's spelling; kept in the schema only to name its replacement.
  versionMode: z.unknown().optional(),
  requireOperationId: z
    .boolean({ error: '"api[].requireOperationId" must be a boolean' })
    .optional(),
  schemaPages: z
    .boolean({ error: '"api[].schemaPages" must be a boolean' })
    .optional(),
  publishSpec: z
    .boolean({ error: '"api[].publishSpec" must be a boolean' })
    .optional(),
  publishCoordinates: z
    .boolean({ error: '"api[].publishCoordinates" must be a boolean' })
    .optional(),
  publishPages: z
    .boolean({ error: '"api[].publishPages" must be a boolean' })
    .optional(),
  bundle: z.boolean({ error: '"api[].bundle" must be a boolean' }).optional(),
  samples: samplesSchema.optional(),
  tryIt: tryItSchema.optional(),
  extensions: extensionsSchema("api[].extensions").optional(),
  routes: routePolicySchema.optional(),
  sidebar: z
    .enum(["full", "on-demand"], {
      error: '"api[].sidebar" must be "full" or "on-demand"',
    })
    .optional(),
};
const apiSpecKeys = new Set(Object.keys(apiSpecShape));
const apiSpecSchema = z
  .object(apiSpecShape)
  .passthrough()
  .superRefine((entry, ctx) => {
    reportUnknownKeys(entry, ctx, apiSpecKeys, {
      removedKeys: {},
      contextLabel: "api entry field",
    });
    const hasSpec = entry.spec !== undefined;
    const hasVersions = entry.versions !== undefined;
    if (hasSpec === hasVersions) {
      ctx.addIssue({
        code: "custom",
        path: [hasVersions ? "spec" : "versions"],
        message: `api collection "${entry.collection}" must set exactly one of "spec" (single reference) or "versions" (a version family)`,
      });
      return;
    }
    // A version family has no shared route policy (no implicit family/version
    // merge) — each version carries its own. Reject a family-level `routes` so
    // it is never silently ignored.
    if (hasVersions && entry.routes !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["routes"],
        message: `api collection "${entry.collection}" sets "routes" at the family level, but a version family carries no shared route policy — move "routes" onto each version entry.`,
      });
    }
    if (entry.versionMode !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["versionMode"],
        message: `api collection "${entry.collection}" sets versionMode, which is now versionUrl. Replace versionMode: "query" with versionUrl: { in: "query" }, and versionMode: "path" with versionUrl: { in: "path" } or nothing`,
      });
    }
    if (!hasVersions) {
      if (entry.versionUrl?.in === "query") {
        ctx.addIssue({
          code: "custom",
          path: ["versionUrl"],
          message: `api collection "${entry.collection}" sets versionUrl: { in: "query" } without "versions" — the query carries a version id, so a single-spec collection has nothing to select`,
        });
      }
      return;
    }

    const versions = entry.versions!;
    if (versions.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["versions"],
        message: `api collection "${entry.collection}" has an empty "versions" array — declare at least one version`,
      });
      return;
    }

    const seenVersion = new Set<string>();
    let defaultCount = 0;
    versions.forEach((v, vi) => {
      if (RESERVED_VERSION_IDS.has(v.version)) {
        ctx.addIssue({
          code: "custom",
          path: ["versions", vi, "version"],
          message: `version id "${v.version}" is reserved — it would collide with the "/${entry.collection}/${v.version}" section URL`,
        });
      }
      if (seenVersion.has(v.version)) {
        ctx.addIssue({
          code: "custom",
          path: ["versions", vi, "version"],
          message: `duplicate version id "${v.version}" in api collection "${entry.collection}"`,
        });
      }
      seenVersion.add(v.version);
      if (v.default) defaultCount += 1;
    });

    if (defaultCount > 1) {
      ctx.addIssue({
        code: "custom",
        path: ["versions"],
        message: `api collection "${entry.collection}" marks ${defaultCount} versions as "default: true" — only one may be the default`,
      });
    }

    const defaultVersion = versions.find((v) => v.default) ?? versions[0]!;
    if (defaultVersion.hidden) {
      ctx.addIssue({
        code: "custom",
        path: ["versions"],
        message: `the default version "${defaultVersion.version}" of api collection "${entry.collection}" cannot be "hidden" — the default owns the bare /${entry.collection} URL`,
      });
    }
  });

const apiSchema = z
  .array(apiSpecSchema)
  .optional()
  .superRefine((entries, ctx) => {
    if (!entries) return;
    const seen = new Set<string>();
    entries.forEach((entry, i) => {
      if (seen.has(entry.collection)) {
        ctx.addIssue({
          code: "custom",
          path: [i, "collection"],
          message: `duplicate api collection "${entry.collection}" — each spec needs a unique collection name`,
        });
      }
      seen.add(entry.collection);
    });
  });

const apiReferenceSchema = z.object({
  collection: z
    .string({ error: '"apiReferences[].collection" must be a non-empty string' })
    .min(1, '"apiReferences[].collection" must be a non-empty string')
    .regex(
      /^[a-z0-9-]+$/,
      '"apiReferences[].collection" must be lowercase letters, digits, and dashes only (it is the coordinate namespace citations resolve against)',
    )
    .refine((c) => !RESERVED_COLLECTION_NAMES.has(c), {
      error:
        '"apiReferences[].collection" must not be "docs", "partials", or "nimbus-api" — those names are reserved',
    }),
  manifest: z
    .string({ error: '"apiReferences[].manifest" must be a string' })
    .min(1, '"apiReferences[].manifest" must be a non-empty string (an https URL or a local file path)')
    .refine(
      (m) => {
        const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(m);
        return !scheme || scheme[1]?.toLowerCase() === "https";
      },
      {
        error:
          '"apiReferences[].manifest" must be an https URL or a local file path — http:// (and other network schemes) are rejected, since the manifest is fetched at build and a plaintext transport lets a network attacker forge the coordinate contract',
      },
    ),
  versions: z
    .array(
      z
        .string({ error: '"apiReferences[].versions" must be a list of version ids' })
        .regex(
          /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/,
          '"apiReferences[].versions" entries must be version ids: lowercase letters and digits separated by "." or "-"',
        ),
      { error: '"apiReferences[].versions" must be a list of version ids' },
    )
    .optional(),
  origin: z
    .string()
    .refine(isAbsoluteHttpUrl, {
      message:
        '"apiReferences[].origin" must be an absolute http(s) URL with a host, e.g. "https://api.example.com"',
    })
    .optional(),
});

const apiReferencesSchema = z
  .array(apiReferenceSchema)
  .optional()
  .superRefine((entries, ctx) => {
    if (!entries) return;
    const seen = new Set<string>();
    entries.forEach((entry, i) => {
      if (seen.has(entry.collection)) {
        ctx.addIssue({
          code: "custom",
          path: [i, "collection"],
          message: `duplicate apiReferences collection "${entry.collection}" — each remote reference needs a unique collection name`,
        });
      }
      seen.add(entry.collection);
    });
  });

const agentsSchema = withStrictKeys(
  z.object({
    mcp: z
      .boolean({ error: '"agents.mcp" must be true or false' })
      .optional(),
    discovery: z
      .boolean({ error: '"agents.discovery" must be true or false' })
      .optional(),
  }),
  {
    removedKeys: {},
    contextLabel: "agents sub-key",
    unknownHint: (key) => {
      const known = ["mcp", "discovery"].find((name) => name === key.toLowerCase());
      return known ? `Did you mean \`${known}\`?` : "";
    },
  },
).optional();

const reviewSchema = withStrictKeys(
  z.object({
    enabled: z
      .boolean({ error: '"review.enabled" must be true or false' })
      .optional(),
    shortcut: z
      .union([z.string(), z.literal(false)], { error: '"review.shortcut" must be a key combination like "Mod+Shift+E", or false' })
      .superRefine((value, ctx) => {
        if (value === false) return;
        const parsed = parseReviewShortcut(value);
        if (typeof parsed === "string") ctx.addIssue({ code: "custom", message: `"review.shortcut" is "${value}": ${parsed}` });
      })
      .optional(),
  }),
  {
    removedKeys: {},
    contextLabel: "review sub-key",
    unknownHint: (key) => (key.toLowerCase() === "enabled" ? "Did you mean `enabled`?" : key.toLowerCase() === "shortcut" ? "Did you mean `shortcut`?" : ""),
  },
).optional();

const nimbusConfigSchema = withStrictKeys(
  z.object({
    site: z
      .string()
      .refine(isAbsoluteHttpUrl, {
        message:
          '"site" must be an absolute http(s) URL with a host, e.g. "https://docs.example.com" (did you forget the "//"?)',
      }),
    title: z.string(),
    description: z.string().optional(),
    locale: z.string().default("en"),
    homeLabel: z.string().default("Home"),
    github: z.string().url().nullable().default(null),
    // editPattern must contain the `{path}` placeholder. Without it,
    // `getEditUrl()` returns the pattern unchanged for every entry — a
    // silent footgun that ships broken edit links to production.
    editPattern: z
      .string()
      .nullable()
      .default(null)
      .refine((v) => v === null || v.includes("{path}"), {
        message:
          '"editPattern" must contain the "{path}" placeholder, which is replaced with the entry source path. ' +
          'Example: "https://github.com/my-org/my-repo/edit/main/{path}"',
      }),
    socialImage: z
      .string({ error: '"socialImage" must be a string (path or URL)' })
      .optional(),
    socialImageAlt: z
      .string({ error: '"socialImageAlt" must be a string' })
      .optional(),
    head: z.array(headElementSchema).default([]),
    sidebar: sidebarSchema,
    features: featuresSchema,
    search: searchSchema,
    versions: versionsSchema,
    api: apiSchema,
    sources: sourcesSchema,
    apiReferences: apiReferencesSchema,
    rendering: renderingSchema,
    agents: agentsSchema,
    review: reviewSchema,
  }),
  {
    removedKeys: REMOVED_CONFIG_KEYS,
    contextLabel: "Config field",
  },
).superRefine((data, ctx) => {
  // Query-mode versions need request rendering: a static site serves the
  // same file whatever the query says. The effective mode uses the same
  // precedence `compileRenderingPolicy` does — the collection override,
  // else the default.
  const shaped = data as {
    api?: { collection?: string; versionUrl?: { in?: string } }[];
    rendering?: { default?: string; collections?: Record<string, string> };
  };
  (shaped.api ?? []).forEach((entry, i) => {
    if (entry.versionUrl?.in !== "query" || !entry.collection) return;
    const effective =
      shaped.rendering?.collections?.[entry.collection] ??
      shaped.rendering?.default ??
      "build";
    if (effective !== "request") {
      ctx.addIssue({
        code: "custom",
        path: ["api", i, "versionUrl"],
        message: `api collection "${entry.collection}" sets versionUrl: { in: "query" }, but its effective rendering mode is "${effective}" — query versions need request rendering: a static site serves the same file whatever the query says`,
      });
    }
  });
  // `bundle: false` serves page data that only a request-rendered page reads.
  (
    (shaped.api as { collection?: string; bundle?: boolean }[] | undefined) ??
    []
  ).forEach((entry, i) => {
    if (entry.bundle !== false || !entry.collection) return;
    const explicit = shaped.rendering?.collections?.[entry.collection];
    const effective = explicit ?? shaped.rendering?.default ?? "build";
    if (effective !== "request") {
      ctx.addIssue({
        code: "custom",
        path: ["api", i, "bundle"],
        message: explicit
          ? `api collection "${entry.collection}" sets bundle: false, but rendering.collections.${entry.collection} is "${explicit}". Set it to "request", or remove bundle: false`
          : `api collection "${entry.collection}" sets bundle: false, which needs it rendered on request. Add rendering: { collections: { ${JSON.stringify(entry.collection)}: "request" } }, or remove bundle: false`,
      });
    }
  });
  // A remote reference must not shadow a locally-built collection.
  const cfg = data as { api?: { collection?: string }[]; apiReferences?: { collection?: string }[] };
  const local = new Set((cfg.api ?? []).map((e) => e.collection));
  (cfg.apiReferences ?? []).forEach((ref, i) => {
    if (ref.collection && local.has(ref.collection)) {
      ctx.addIssue({
        code: "custom",
        path: ["apiReferences", i, "collection"],
        message: `apiReferences collection "${ref.collection}" collides with a local api collection — a citation namespace resolves to one source, and the local spec wins`,
      });
    }
  });
});

export interface ValidateNimbusConfigOptions {
  /**
   * `sources` couldn't be read (a computed map in `check`): skip the checks
   * that need it (a spec's source and path) and run everything else.
   */
  deferSources?: boolean;
}

export function validateNimbusConfig(
  input: unknown,
  options: ValidateNimbusConfigOptions = {},
): NimbusConfig {
  const result = nimbusConfigSchema.safeParse(input);
  const sourceIssues = options.deferSources ? [] : sourceSpecIssues(input);
  if (result.success && sourceIssues.length === 0) {
    // Zod safeParse upstream validated the shape against nimbusConfigSchema;
    // double-cast restores the type info tsc lost through the schema's
    // generic `Record<string, unknown>` representation.
    return result.data as unknown as NimbusConfig;
  }

  // Build a content-author-readable issue list. Each line carries:
  //   - the dotted config path (so it's greppable in nimbus.config.ts)
  //   - the validator message
  //   - the offending value (truncated) when one was supplied
  const allIssues: Array<{ path: PropertyKey[]; message: string }> = [
    ...(result.success ? [] : result.error.issues),
    ...sourceIssues,
  ];
  const issues = allIssues
    .map((issue) => {
      // Zod v4 widens path entries to PropertyKey. Symbols never appear in
      // our schema (no symbol keys), so it's safe to coerce to string|number
      // for both display and value lookup.
      const issuePath = issue.path
        .filter((p): p is string | number => typeof p !== "symbol");
      const display = issuePath.length > 0 ? issuePath.join(".") : "(root)";
      const received = formatReceived(input, issuePath);
      const tail = received === null ? "" : `\n      received: ${received}`;
      return `  - ${display}: ${issue.message}${tail}`;
    })
    .join("\n");

  throw new Error(
    `Invalid nimbus.config — fix these issues:\n${issues}\n\n` +
      `See https://nimbus-docs.com/reference/configuration/ for the full config schema.`,
  );
}

/**
 * Resolve the value at `path` inside the raw input and format it for an
 * error message. Returns null when the path is unreachable (e.g. a
 * required key is missing entirely — in that case the message itself
 * already says "Required", so we don't double up).
 */
function formatReceived(input: unknown, path: ReadonlyArray<string | number>): string | null {
  let cursor: unknown = input;
  for (const key of path) {
    if (cursor === null || typeof cursor !== "object") return null;
    cursor = (cursor as Record<string | number, unknown>)[key];
    if (cursor === undefined) return null;
  }
  if (cursor === undefined) return null;
  // A source's `repo` could carry a credential: never echo it, nor the
  // objects around it (the message shows it redacted).
  // A URL's query string could too.
  if (path[0] === "sources" && (path.length < 3 || path[2] === "repo" || path[2] === "url")) return null;
  try {
    const json = JSON.stringify(cursor);
    if (json === undefined) return String(cursor);
    return json.length > 120 ? `${json.slice(0, 117)}...` : json;
  } catch {
    return String(cursor);
  }
}

/**
 * `virtual:nimbus/remote-operations`: every operation from another site that
 * this site's pages show in a coordinate component.
 *
 * The coordinates come from the page and partial bodies content sync already
 * holds, each read once per change of its digest. The operations are read
 * after sync and before anything renders, against the references read at
 * setup, so a build uses one deployment of the other site throughout and
 * rendering never fetches from it.
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { walkFilesSync } from "../fs-walk.js";
import { getPreparedMarkdownRevision, preparedContentEntries } from "../prepared-markdown-registry.js";
import { componentCoordinates } from "../transform.js";
import type { CoordinateSource, CoordinateSources } from "./coordinate-components.js";
import { CITATION_SENTINEL, parseCitation } from "./citations.js";
import type { CoordinateIndex, RemotePageSource } from "./coordinate-document.js";
import {
  createRemoteFiles,
  readRemoteOperations,
  RemotePagesGone,
  type RemoteFiles,
  type RemoteOperationSnapshot,
} from "./remote-coordinate-source.js";
import type { ApiOperationPage } from "./api-view-types.js";

export { RemotePagesGone };
export const REMOTE_OPERATIONS_ID = "virtual:nimbus/remote-operations";
const RESOLVED = `\0${REMOTE_OPERATIONS_ID}`;

function scopeOf(value: string): string | undefined {
  const parsed = parseCitation(`${CITATION_SENTINEL}${value.trim()}`);
  if (!parsed || "fault" in parsed) return undefined;
  return parsed.version === undefined ? parsed.collection : `${parsed.collection}@${parsed.version}`;
}

export function remoteOperations(options: {
  root: () => string;
  /** Astro's `src/pages`: MDX routes outside content collections. */
  pagesDir: () => string;
  /** The citation index as last read, with the other sites' references. */
  index: () => CoordinateIndex;
  /** The `apiReferences` manifest of a collection, if this site references it. */
  referenced: (collection: string) => string | undefined;
}) {
  type Known = { digest: string | number | undefined; filePath: string | undefined; values: readonly string[] };
  const byEntry = new Map<string, Map<string, Known>>();
  const byPage = new Map<string, { stamp: string; values: readonly string[] }>();
  let scopes: Record<string, RemotePageSource> = Object.create(null);
  let snapshot: RemoteOperationSnapshot = Object.create(null);
  let sources = new Map<string, CoordinateSource>();
  let read: { revision: number | undefined; index: CoordinateIndex; done: Promise<string> } | undefined;
  /** One reading of the references: its files and the operations read from them. */
  let reading:
    | { index: CoordinateIndex; files: RemoteFiles; resolved: Map<string, Promise<ApiOperationPage>> }
    | undefined;

  const unavailable = (scope: string): never => {
    const [collection, version] = scope.split("@") as [string, string | undefined];
    if (version !== undefined && !options.index().hasScope(scope)) {
      throw new Error(
        `nimbus-docs: this site doesn't read version "${version}" of the API reference "${collection}". Add "${version}" to its \`apiReferences[].versions\`.`,
      );
    }
    throw new Error(
      `nimbus-docs: the API reference "${collection}" from ${options.referenced(collection)} could not be read or publishes no page data for "${scope}", so its operations can't be shown.`,
    );
  };

  /** Each coordinate-component value naming a referenced collection, once, with the first page using it. */
  const values = () => {
    const found = new Map<string, { value: string; scope: string; usedIn: string }>();
    const add = (all: readonly string[], usedIn: () => string) => {
      for (const value of all) {
        if (found.has(value)) continue;
        const scope = scopeOf(value);
        if (!scope || options.referenced(scope.split("@")[0]!) === undefined) continue;
        found.set(value, { value, scope, usedIn: usedIn() });
      }
    };
    for (const entry of preparedContentEntries(options.root())) {
      if (typeof entry.body !== "string") continue;
      let collection = byEntry.get(entry.collection);
      if (!collection) byEntry.set(entry.collection, (collection = new Map()));
      let known = collection.get(entry.id);
      if (!known || known.digest === undefined || known.digest !== entry.digest || known.filePath !== entry.filePath) {
        known = {
          digest: entry.digest,
          filePath: entry.filePath,
          values: entry.body.includes("coordinate") ? componentCoordinates(entry.body, entry.filePath) : [],
        };
        collection.set(entry.id, known);
      }
      add(known.values, () =>
        entry.filePath ? path.relative(process.cwd(), entry.filePath) : `${entry.collection}:${entry.id}`,
      );
    }
    for (const file of walkFilesSync(options.pagesDir(), { onReadError: "lenient" })) {
      if (!file.abs.endsWith(".mdx")) continue;
      const stats = statSync(file.abs);
      const stamp = `${stats.mtimeMs}:${stats.size}`;
      let known = byPage.get(file.abs);
      if (known?.stamp !== stamp) {
        const body = readFileSync(file.abs, "utf8");
        known = { stamp, values: body.includes("coordinate") ? componentCoordinates(body, file.abs) : [] };
        byPage.set(file.abs, known);
      }
      add(known.values, () => path.relative(process.cwd(), file.abs));
    }
    return [...found.values()];
  };

  /** Reads against the current content and references, once per change of either. */
  const current = (prune: boolean) => {
    const revision = getPreparedMarkdownRevision(options.root());
    const index = options.index();
    if (read && read.revision === revision && read.index === index) return read.done;
    if (reading?.index !== index) {
      reading = {
        index,
        files: createRemoteFiles(path.join(options.root(), ".nimbus", "cache", "remote-pages")),
        resolved: new Map(),
      };
    }
    const { files, resolved } = reading;
    const latest = { revision, index } as NonNullable<typeof read>;
    const done = (async () => {
      const next = index.remotePageSources();
      const operations = await readRemoteOperations({ values: values(), scopes: next, files, unavailable, resolved });
      if (read && read !== latest) return read.done;
      if (prune) await files.prune();
      scopes = next;
      snapshot = operations;
      sources = new Map();
      return `export const operations = JSON.parse(${JSON.stringify(JSON.stringify(operations))});\n`;
    })();
    latest.done = done;
    read = latest;
    done.catch(() => {
      if (read === latest) read = undefined;
    });
    return done;
  };

  return {
    /**
     * Read the operations, after content sync and before rendering. Throws
     * `RemotePagesGone` when the other site has deployed twice since its
     * references were read: read them again, then call this again.
     */
    async prepare() {
      await current(true);
    },
    /** For the Markdown pass: the operations read, never fetched again. */
    sources: (async (collection, version) => {
      const scope = version === undefined ? collection : `${collection}@${version}`;
      if (!Object.hasOwn(snapshot, scope)) {
        if (options.referenced(collection) !== undefined && !Object.hasOwn(scopes, scope)) unavailable(scope);
        return undefined;
      }
      let source = sources.get(scope);
      if (!source) {
        const operations = snapshot[scope]!;
        source = {
          coordinates: new Set(Object.keys(operations)),
          async operation(coordinate: string) {
            return Object.hasOwn(operations, coordinate) ? operations[coordinate] : undefined;
          },
        };
        sources.set(scope, source);
      }
      return source;
    }) satisfies CoordinateSources,
    plugin: {
      name: "nimbus-docs:remote-operations",
      resolveId(id: string) {
        return id === REMOTE_OPERATIONS_ID ? RESOLVED : undefined;
      },
      load(id: string) {
        return id === RESOLVED ? current(false) : undefined;
      },
    },
  };
}

export type RemoteOperations = ReturnType<typeof remoteOperations>;

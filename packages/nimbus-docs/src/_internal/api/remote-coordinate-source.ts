/**
 * Operations from another site's API reference, for the coordinate components:
 * the records its own operation pages render from, read from its page index and
 * only the packs that hold an operation shown here.
 *
 * Index and pack files are named by their content, so each is read once. A
 * file that has gone throws `RemotePagesGone`: the other site deployed since
 * its manifest was read, and the caller reads the references again.
 */

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parsePageAssetIndex, type ParsedPageAssetIndex } from "../page-assets.js";
import type { ApiOperationPage } from "./api-view-types.js";
import { resolveComponentCoordinate, type CoordinateSource } from "./coordinate-components.js";
import type { RemotePageSource } from "./coordinate-document.js";
import { resolvePageLinks } from "./page-assets-links.js";
import { trustRemoteRecord } from "./remote-record-trust.js";

const FETCH_TIMEOUT_MS = 10_000;
/** Above any real index or pack (a large API's index is about 4 MB, a pack 1 MB). */
const MAX_BYTES = 64 * 1024 * 1024;
const packFile = /^(?:_nimbus\/pages\/)?((?:record|pack)-[a-f0-9]+\.json)$/;

export class RemotePagesGone extends Error {}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: "error" });
  if (response.status === 404 || response.status === 410) throw new RemotePagesGone(`HTTP ${response.status} for ${url}`);
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} for ${url}`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error(`${url} is larger than this reads`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Content-named files, read once each for the life of the cache. With a
 * directory, each is kept on disk too, so a later build downloads only what
 * changed; `prune` keeps just the files the latest read used.
 */
export function createRemoteFiles(directory?: string) {
  const files = new Map<string, Promise<unknown>>();
  const indexes = new Map<string, Promise<ParsedPageAssetIndex>>();
  const used = new Set<string>();
  const once = <T>(cache: Map<string, Promise<T>>, url: string, load: () => Promise<T>) => {
    let file = cache.get(url);
    if (!file) {
      file = load();
      file.catch(() => cache.delete(url));
      cache.set(url, file);
    }
    return file;
  };
  const text = async (url: string) => {
    const digest = /-([a-f0-9]{64})\.json$/.exec(new URL(url).pathname)?.[1];
    const named = (body: string) => createHash("sha256").update(body).digest("hex") === digest;
    if (!digest) return fetchText(url);
    const download = async () => {
      const body = await fetchText(url);
      if (!named(body)) throw new Error(`${url} doesn't match the hash in its name`);
      return body;
    };
    if (!directory) return download();
    const name = `${createHash("sha256").update(url).digest("hex")}.json`;
    used.add(name);
    const file = path.join(directory, name);
    const kept = await readFile(file, "utf8").catch(() => undefined);
    if (kept !== undefined && named(kept)) return kept;
    const body = await download();
    await mkdir(directory, { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, body);
    await rename(temporary, file);
    return body;
  };
  return {
    read: (url: string) => once(files, url, async () => JSON.parse(await text(url))),
    index: (url: string) => once(indexes, url, async () => parsePageAssetIndex(JSON.parse(await text(url)))),
    async prune() {
      if (!directory) return;
      const names = await readdir(directory).catch(() => [] as string[]);
      await Promise.all(
        names
          .filter((name) => name.endsWith(".json") && !used.has(name))
          .map((name) => rm(path.join(directory, name), { force: true })),
      );
    },
  };
}
export type RemoteFiles = ReturnType<typeof createRemoteFiles>;

async function sourceOf(remote: RemotePageSource, files: RemoteFiles): Promise<CoordinateSource> {
  const index = await files.index(remote.pages).catch((error: unknown) => {
    if (error instanceof RemotePagesGone) throw error;
    throw new Error(
      `nimbus-docs: ${remote.pages} isn't page data this version of Nimbus reads (${(error as Error).message}). The two sites may need the same Nimbus release.`,
      { cause: error },
    );
  });
  const { origin = "", path, query } = remote.route;
  const urls = {
    page: (slug: string) => `${origin}${slug ? `${path}/${slug}` : path || "/"}${query}`,
    markdown: (slug: string) => (remote.isDefault ? `${origin}${path}${slug ? `/${slug}` : ""}/index.md` : undefined),
  };
  return {
    coordinates: new Set(index.byId.keys()),
    async operation(coordinate) {
      const row = index.byId.get(coordinate);
      if (!row) return undefined;
      const file = packFile.exec(row.location.filename)?.[1];
      if (!file) throw new Error(`nimbus-docs: ${remote.pages} names an unexpected file, ${row.location.filename}.`);
      const pack = await files.read(new URL(file, remote.pages).href);
      const key = row.location.key;
      const record = key === undefined ? pack : (pack as { records?: Record<string, unknown> }).records?.[key];
      if (record === undefined || (record as { coordinate?: unknown }).coordinate !== coordinate) {
        throw new Error(`nimbus-docs: ${file} has no page ${coordinate}.`);
      }
      const page = (await trustRemoteRecord(resolvePageLinks(record, index, urls))) as { kind?: string };
      return page.kind === "operation" ? (page as ApiOperationPage) : undefined;
    },
  };
}

/** Scope (`collection` or `collection@version`) → coordinate → operation. */
export type RemoteOperationSnapshot = Record<string, Record<string, ApiOperationPage>>;

/**
 * Every operation the given coordinate-component values name on another site,
 * read against one reading of the references.
 */
export async function readRemoteOperations(options: {
  values: Array<{ value: string; scope: string; usedIn: string }>;
  scopes: Record<string, RemotePageSource>;
  files: RemoteFiles;
  /** A scope this site references but can't show; throws with the reason. */
  unavailable: (scope: string) => never;
  /** Operations already read against the same references, by value. */
  resolved?: Map<string, Promise<ApiOperationPage>>;
}): Promise<RemoteOperationSnapshot> {
  const sources = new Map<string, Promise<CoordinateSource>>();
  const resolved = options.resolved ?? new Map<string, Promise<ApiOperationPage>>();
  const lookup = async (collection: string, version: string | undefined) => {
    const scope = version === undefined ? collection : `${collection}@${version}`;
    const remote = options.scopes[scope];
    if (!remote) options.unavailable(scope);
    let source = sources.get(scope);
    if (!source) sources.set(scope, (source = sourceOf(remote, options.files)));
    return source;
  };
  const snapshot: RemoteOperationSnapshot = Object.create(null);
  await Promise.all(
    options.values.map(async ({ value, scope, usedIn }) => {
      try {
        let operation = resolved.get(value);
        if (!operation) {
          operation = resolveComponentCoordinate(value, lookup).then((found) => found.operation);
          operation.catch(() => resolved.delete(value));
          resolved.set(value, operation);
        }
        const page = await operation;
        (snapshot[scope] ??= Object.create(null))[page.coordinate] = page;
      } catch (error) {
        if (error instanceof RemotePagesGone) throw error;
        throw new Error(`${(error as Error).message} Used in ${usedIn}.`, { cause: error });
      }
    }),
  );
  return snapshot;
}

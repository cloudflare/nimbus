import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import type { Features } from "satteri";
import type { AdmonitionTransformOptions } from "../admonition-transform.js";
import { createOffsetMap, type OffsetMap } from "./offset-map.js";

export interface ReviewFile {
  id: number;
  path: string;
  text: string;
  rev: string;
}

export interface Preparation {
  file: Omit<ReviewFile, "text">;
  base: number;
  map: Pick<OffsetMap, "toOriginal">;
  shift: number;
  exact?: (from: number, to: number) => boolean;
}

interface Compiled {
  rev: string;
  features: Features;
  admonitions: AdmonitionTransformOptions | undefined;
}

interface ReviewState {
  active: boolean;
  root: string | undefined;
  loaded: (file: string) => boolean;
  ids: Map<string, number>;
  paths: string[];
  preparations: Map<string, Preparation>;
  compiled: Map<number, Compiled>;
  admonitions: Map<string, AdmonitionTransformOptions & { source: string }>;
}

const STATE_KEY = Symbol.for("@cloudflare/nimbus-docs/review/v1");
const stateGlobal = globalThis as typeof globalThis & { [STATE_KEY]?: ReviewState };

export function reviewState(): ReviewState {
  return (stateGlobal[STATE_KEY] ??= {
    active: false,
    root: undefined,
    loaded: () => false,
    ids: new Map(),
    paths: [],
    preparations: new Map(),
    compiled: new Map(),
    admonitions: new Map(),
  });
}

export function configureReview(root: string, loaded: (file: string) => boolean): void {
  const state = reviewState();
  state.root = realpathSync(root);
  state.loaded = loaded;
}

export function revisionOf(text: string): string {
  return createHash("sha1").update(text).digest("hex").slice(0, 12);
}

const texts = new Map<string, string>();

export function rememberText(text: string): string {
  const rev = revisionOf(text);
  texts.delete(rev);
  texts.set(rev, text);
  if (texts.size > 64) texts.delete(texts.keys().next().value!);
  return rev;
}

export function textAt(rev: string): string | undefined {
  return texts.get(rev);
}

const REVIEWABLE = /\.mdx?$/;

function allowed(real: string): boolean {
  const state = reviewState();
  if (!state.root || !REVIEWABLE.test(real)) return false;
  const inside = (dir: string) => real.startsWith(dir + path.sep);
  return inside(state.root) && !inside(path.join(state.root, ".nimbus")) && state.loaded(real);
}

function readVerified(real: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = openSync(real, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(fd);
    const expected = statSync(real);
    if (!opened.isFile() || opened.ino !== expected.ino || opened.dev !== expected.dev) return undefined;
    if (realpathSync(real) !== real) return undefined;
    return readFileSync(fd, "utf8");
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function reviewableFile(file: string): ReviewFile | undefined {
  let real: string;
  try {
    real = realpathSync(file);
  } catch {
    return undefined;
  }
  if (!allowed(real)) return undefined;
  const text = readVerified(real);
  if (text === undefined) return undefined;
  const state = reviewState();
  let id = state.ids.get(real);
  if (id === undefined) {
    id = state.paths.push(real) - 1;
    state.ids.set(real, id);
  }
  return { id, path: real, text, rev: rememberText(text) };
}

export function reviewFileById(id: number): ReviewFile | undefined {
  const recorded = reviewState().paths[id];
  if (recorded === undefined || !allowed(recorded)) return undefined;
  const text = readVerified(recorded);
  return text === undefined ? undefined : { id, path: recorded, text, rev: rememberText(text) };
}

// From astro packages/internal-helpers/src/frontmatter.ts (MIT).
const FRONTMATTER = /(?:^﻿?|^\s*\n)(?:---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;

function frontmatterSpan(text: string): { start: number; end: number } | undefined {
  const match = FRONTMATTER.exec(text);
  if (!match) return undefined;
  const delimiter = text.slice(match.index).trimStart().replace(/^﻿/, "").slice(0, 3);
  const block = `${delimiter}${match[1]}${delimiter}`;
  const start = text.indexOf(block);
  return start === -1 ? undefined : { start, end: start + block.length };
}

export function blankFrontmatter(text: string): string {
  const span = frontmatterSpan(text);
  if (!span) return text;
  return text.slice(0, span.start) + text.slice(span.start, span.end).replace(/[^\r\n]/g, " ") + text.slice(span.end);
}

const MAX_PREPARATIONS = 500;

function baseOf(fileText: string, authored: string): number | undefined {
  const bom = fileText.charCodeAt(0) === 0xfeff ? 1 : 0;
  const text = fileText.slice(bom);
  if (authored === fileText || authored === blankFrontmatter(fileText)) return 0;
  if (authored === text || authored === blankFrontmatter(text)) return bom;
  const span = frontmatterSpan(fileText);
  const before = span ? fileText.slice(0, span.start) : "";
  const content = span ? before + fileText.slice(span.end) : fileText;
  if (authored !== content.trim()) return undefined;
  const lead = content.length - content.trimStart().length;
  if (!span || lead < before.length) return lead;
  return span.end + (lead - before.length);
}

interface PreparationScope {
  record?: Preparation;
}

const SCOPE_KEY = Symbol.for("@cloudflare/nimbus-docs/review-scope/v1");
const scopeGlobal = globalThis as typeof globalThis & { [SCOPE_KEY]?: AsyncLocalStorage<PreparationScope> };
const preparationScope = (scopeGlobal[SCOPE_KEY] ??= new AsyncLocalStorage<PreparationScope>());

export function withPreparationScope<T>(render: () => T): T {
  return preparationScope.run({}, render);
}

function preparationFor(file: string, authored: string, prepared: string, loaded: string | undefined): Preparation | undefined {
  const reviewed = reviewableFile(file);
  if (!reviewed) return undefined;
  const inner = createOffsetMap(authored, prepared);
  if (!inner) return undefined;
  const { id, path: real, rev } = reviewed;
  const shift = prepared.charCodeAt(0) === 0xfeff ? 1 : 0;
  const base = baseOf(reviewed.text, authored);
  if (base !== undefined) return { file: { id, path: real, rev }, base, map: inner, shift };
  if (loaded === undefined || baseOf(reviewed.text, loaded) === undefined) return undefined;
  const outer = createOffsetMap(reviewed.text, authored);
  if (!outer) return undefined;
  const map = {
    toOriginal(offset: number, side: "start" | "end") {
      const at = inner.toOriginal(offset, side);
      return at === undefined ? undefined : outer.toOriginal(at, side);
    },
  };
  return { file: { id, path: real, rev }, base: 0, map, shift, exact: outer.unchanged };
}

export function notePreparation(
  file: string | undefined,
  authored: string,
  prepared: string,
  format: "markdown" | "mdx",
  loaded?: string,
): string {
  const state = reviewState();
  if (!state.active || !file) return prepared;
  const record = preparationFor(file, authored, prepared, loaded);
  if (format === "markdown") {
    const scope = preparationScope.getStore();
    if (scope) scope.record = record;
    return prepared;
  }
  if (!record) return prepared;
  const key = compiledKey(record.file.path, blankFrontmatter(prepared).slice(record.shift));
  state.preparations.delete(key);
  if (state.preparations.size >= MAX_PREPARATIONS) state.preparations.delete(state.preparations.keys().next().value!);
  state.preparations.set(key, record);
  return prepared;
}

const loadedSources = new WeakMap<object, string>();

export function noteSource(transform: object, code: string): void {
  if (reviewState().active && !loadedSources.has(transform)) loadedSources.set(transform, code);
}

export const loadedSource = (transform: object): string | undefined => loadedSources.get(transform);

const compiledKey = (file: string, compiled: string) => `${file}\0${compiled}`;

export function takePreparation(file: string, compiled: string): Preparation | undefined {
  let real: string;
  try {
    real = realpathSync(file);
  } catch {
    return undefined;
  }
  const scope = preparationScope.getStore();
  if (scope) {
    const record = scope.record;
    scope.record = undefined;
    return record?.file.path === real ? record : undefined;
  }
  return reviewState().preparations.get(compiledKey(real, compiled));
}

export function recordAdmonitions(file: string, source: string, options: AdmonitionTransformOptions): void {
  const state = reviewState();
  if (!state.active) return;
  try {
    state.admonitions.set(realpathSync(file), { ...options, source });
  } catch {
    return;
  }
}

export function recordCompile(file: Omit<ReviewFile, "text">, source: string, features: Features): void {
  const state = reviewState();
  const admonitions = state.admonitions.get(file.path);
  state.compiled.set(file.id, {
    rev: file.rev,
    features,
    admonitions: admonitions?.source === source ? { typeAliases: admonitions.typeAliases } : undefined,
  });
}

export function latestCompile(id: number): Compiled | undefined {
  return reviewState().compiled.get(id);
}

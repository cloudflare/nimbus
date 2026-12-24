interface Run {
  compiled: number;
  original: number;
  length: number;
}

export interface OffsetMap {
  toOriginal(offset: number, side: "start" | "end"): number | undefined;
  unchanged(from: number, to: number): boolean;
}

const MAX_EDITS = 2000;
const MAX_TOTAL_EDITS = 20_000;

interface Budget {
  left: number;
}

export interface Hunk {
  fromStart: number;
  fromEnd: number;
  toStart: number;
  toEnd: number;
}

export function diffHunks(from: string, to: string): Hunk[] | undefined {
  const runs = diffRuns(from, to);
  if (!runs) return undefined;
  const hunks: Hunk[] = [];
  let a = 0;
  let b = 0;
  for (const run of [...runs, { original: from.length, compiled: to.length, length: 0 }]) {
    if (run.original > a || run.compiled > b) hunks.push({ fromStart: a, fromEnd: run.original, toStart: b, toEnd: run.compiled });
    a = run.original + run.length;
    b = run.compiled + run.length;
  }
  return hunks;
}

export function stringIndexer(text: string): (offset: number) => number {
  const bom = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  return (offset) => offset + bom;
}

export function createOffsetMap(original: string, compiled: string): OffsetMap | undefined {
  const runs = diffRuns(original, compiled);
  if (!runs) return undefined;
  return {
    toOriginal(offset, side) {
      for (const run of runs) {
        const inside =
          side === "start"
            ? offset >= run.compiled && offset < run.compiled + run.length
            : offset > run.compiled && offset <= run.compiled + run.length;
        if (inside) return run.original + offset - run.compiled;
      }
      if (offset === 0 && side === "start") return runs[0]?.compiled === 0 ? runs[0].original : undefined;
      const last = runs.at(-1);
      return last && side === "end" && offset === last.compiled + last.length
        ? last.original + last.length
        : undefined;
    },
    unchanged: (from, to) => runs.some((run) => from >= run.original && to <= run.original + run.length),
  };
}

const lines = (text: string) => text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? [];

function diffRuns(a: string, b: string): Run[] | undefined {
  const aLines = lines(a);
  const bLines = lines(b);
  if (aLines.length !== bLines.length) return diffChars(a, b, { left: MAX_EDITS });
  const budget: Budget = { left: MAX_TOTAL_EDITS };
  const runs: Run[] = [];
  let original = 0;
  let compiled = 0;
  for (let index = 0; index < aLines.length; index++) {
    const from = aLines[index]!;
    const to = bLines[index]!;
    const lineRuns = from === to ? [{ original: 0, compiled: 0, length: from.length }] : (diffChars(from, to, budget) ?? []);
    for (const run of lineRuns) {
      if (!run.length) continue;
      const shifted = { original: run.original + original, compiled: run.compiled + compiled, length: run.length };
      const last = runs.at(-1);
      if (last && last.original + last.length === shifted.original && last.compiled + last.length === shifted.compiled)
        last.length += shifted.length;
      else runs.push(shifted);
    }
    original += from.length;
    compiled += to.length;
  }
  if (!runs.length) runs.push({ original: 0, compiled: 0, length: 0 });
  return runs;
}

function diffChars(a: string, b: string, budget: Budget): Run[] | undefined {
  let prefix = 0;
  const shortest = Math.min(a.length, b.length);
  while (prefix < shortest && a.charCodeAt(prefix) === b.charCodeAt(prefix)) prefix++;
  let suffix = 0;
  while (
    suffix < shortest - prefix &&
    a.charCodeAt(a.length - 1 - suffix) === b.charCodeAt(b.length - 1 - suffix)
  )
    suffix++;
  const middle = myers(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix), budget);
  if (!middle) return undefined;
  const runs: Run[] = [];
  const push = (original: number, compiled: number, length: number) => {
    if (!length) return;
    const last = runs.at(-1);
    if (last && last.original + last.length === original && last.compiled + last.length === compiled)
      last.length += length;
    else runs.push({ original, compiled, length });
  };
  push(0, 0, prefix);
  for (const run of middle) push(run.original + prefix, run.compiled + prefix, run.length);
  push(a.length - suffix, b.length - suffix, suffix);
  if (!runs.length) runs.push({ original: 0, compiled: 0, length: 0 });
  return runs;
}

function myers(a: string, b: string, budget: Budget): Run[] | undefined {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, MAX_EDITS, budget.left);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  const at = (d: number, k: number) => trace[d]![k + d + 1]!;
  let found = n === 0 && m === 0 ? 0 : -1;
  if (found === -1) {
    outer: for (let d = 0; d <= max; d++) {
      trace.push(v.slice(offset - d - 1, offset + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x =
          k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!)
            ? v[offset + k + 1]!
            : v[offset + k - 1]! + 1;
        let y = x - k;
        while (x < n && y < m && a.charCodeAt(x) === b.charCodeAt(y)) {
          x++;
          y++;
        }
        v[offset + k] = x;
        if (x >= n && y >= m) {
          found = d;
          break outer;
        }
      }
    }
  }
  budget.left -= found === -1 ? max : found;
  if (found === -1) return undefined;
  const runs: Run[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const k = x - y;
    const prevK = k === -d || (k !== d && at(d, k - 1) < at(d, k + 1)) ? k + 1 : k - 1;
    const prevX = at(d, prevK);
    const prevY = prevX - prevK;
    const startX = prevK === k + 1 ? prevX : prevX + 1;
    const startY = startX - k;
    if (x > startX) runs.push({ original: startX, compiled: startY, length: x - startX });
    x = prevX;
    y = prevY;
  }
  if (x > 0) runs.push({ original: 0, compiled: 0, length: x });
  return runs.reverse();
}

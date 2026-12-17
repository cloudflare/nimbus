import { diffHunks, type Hunk } from "./offset-map.js";

interface Patch {
  from: number;
  to: number;
  afterStart: number;
  afterEnd: number;
}

function slid(source: string, hunks: Hunk[]): Hunk[] {
  return hunks.map((hunk) => {
    const moved = { ...hunk };
    if (moved.toStart !== moved.toEnd) return moved;
    while (moved.fromEnd < source.length && source[moved.fromStart] === source[moved.fromEnd]) {
      moved.fromStart++;
      moved.fromEnd++;
      moved.toStart++;
      moved.toEnd++;
    }
    return moved;
  });
}

function alignment(source: string, before: string) {
  const hunks = diffHunks(source, before);
  if (!hunks) return undefined;
  const sourceAt = new Array<number | undefined>(before.length + 1).fill(undefined);
  const run = new Array<number>(before.length).fill(-1);
  let s = 0;
  let b = 0;
  let id = 0;
  for (const hunk of [...slid(source, hunks), { fromStart: source.length, fromEnd: source.length, toStart: before.length, toEnd: before.length }]) {
    id++;
    while (b < hunk.toStart && s < hunk.fromStart) {
      sourceAt[b] = s;
      run[b] = id;
      b++;
      s++;
    }
    s = hunk.fromEnd;
    b = hunk.toEnd;
  }
  return { sourceAt, run };
}

export function threeWay(source: string, before: string, after: string): string | undefined {
  if (before === after) return source;
  const aligned = alignment(source, before);
  const hunks = diffHunks(before, after);
  if (!aligned || !hunks) return undefined;
  const { sourceAt, run } = aligned;
  const mapped = (index: number) => index >= 0 && index < before.length && run[index] !== -1;
  const startAnchor = (position: number): number | undefined => {
    if (position === 0) return 0;
    if (mapped(position - 1)) return sourceAt[position - 1]! + 1;
    if (mapped(position)) return sourceAt[position];
    return undefined;
  };
  const endAnchor = (position: number): number | undefined => {
    if (position === before.length) return mapped(position - 1) ? sourceAt[position - 1]! + 1 : source.length;
    if (mapped(position)) return sourceAt[position];
    if (mapped(position - 1)) return sourceAt[position - 1]! + 1;
    return undefined;
  };
  const patches: Patch[] = [];
  for (const hunk of hunks) {
    let { fromStart, fromEnd, toStart, toEnd } = hunk;
    while (startAnchor(fromStart) === undefined) {
      fromStart--;
      toStart--;
    }
    while (endAnchor(fromEnd) === undefined) {
      fromEnd++;
      toEnd++;
    }
    const from = startAnchor(fromStart)!;
    const to = Math.max(from, endAnchor(fromEnd)!);
    const last = patches.at(-1);
    if (last && from <= last.to) {
      last.to = Math.max(last.to, to);
      last.afterEnd = toEnd;
    } else patches.push({ from, to, afterStart: toStart, afterEnd: toEnd });
  }
  let result = source;
  for (const patch of patches.reverse()) result = result.slice(0, patch.from) + after.slice(patch.afterStart, patch.afterEnd) + result.slice(patch.to);
  return result;
}

import { parseLike, type MdastNode } from "./lookup.js";
import type { ReviewFile } from "./state.js";

interface Kept {
  start: number;
  end: number;
  shift: number;
}

const PROSE = new Set(["paragraph", "heading"]);

const kinds = (node: MdastNode) => (node.children ?? []).map((child) => `${child.type}:${child.name ?? ""}`).join();

/**
 * Finds text of a page's source in its file after a site's own Vite plugin rewrote that
 * source. Blocks are matched by their place, never by their text, which can repeat: a
 * block is found only if it reads the same in both and no block beside it came or went.
 */
export function keptBlocks(file: ReviewFile, rewritten: string): (from: number, to: number) => { from: number; to: number } | undefined {
  const kept: Kept[] = [];
  const match = (before: MdastNode, after: MdastNode) => {
    if (kinds(before) !== kinds(after)) return;
    before.children?.forEach((block, index) => {
      const other = after.children![index]!;
      const [at, until] = [block.position?.start.offset, block.position?.end.offset];
      const [start, end] = [other.position?.start.offset, other.position?.end.offset];
      if (at === undefined || until === undefined || start === undefined || end === undefined) return;
      if (file.text.slice(at, until) === rewritten.slice(start, end)) kept.push({ start, end, shift: at - start });
      else if (!PROSE.has(block.type)) match(block, other);
    });
  };
  try {
    const [before, after] = [parseLike(file, file.text), parseLike(file, rewritten)];
    if (before && after) match(before, after);
  } catch {
    return () => undefined;
  }
  return (from, to) => {
    const block = kept.find(({ start, end }) => from >= start && to <= end);
    return block && { from: from + block.shift, to: to + block.shift };
  };
}

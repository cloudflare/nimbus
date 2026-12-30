import { parseLike, type MdastNode } from "./lookup.js";
import type { ReviewFile } from "./state.js";

interface Block {
  node: MdastNode;
  text: string;
  start: number;
  end: number;
}

const PROSE = new Set(["paragraph", "heading"]);

const blocksIn = (node: MdastNode, source: string): Block[] =>
  PROSE.has(node.type)
    ? []
    : (node.children ?? []).map((child) => {
        const start = child.position?.start.offset ?? 0;
        const end = child.position?.end.offset ?? start;
        return { node: child, text: source.slice(start, end), start, end };
      });

const sameKind = (a: Block, b: Block | undefined) => a.node.type === b?.node.type && a.node.name === b.node.name;

/**
 * Finds text of a page's source in its file after a site's own Vite plugin rewrote that
 * source. A block is found only if it has the same text in the same place, and the file
 * has that text once: otherwise it could be another copy that the plugin moved there.
 */
export function keptBlocks(file: ReviewFile, rewritten: string): (from: number, to: number) => { from: number; to: number } | undefined {
  const copies = new Map<string, number>();
  const count = (node: MdastNode) => {
    for (const block of blocksIn(node, file.text)) {
      copies.set(block.text, (copies.get(block.text) ?? 0) + 1);
      count(block.node);
    }
  };
  const kept: { start: number; end: number; shift: number }[] = [];
  const match = (before: MdastNode, after: MdastNode) => {
    const old = blocksIn(before, file.text);
    const now = blocksIn(after, rewritten);
    if (old.length !== now.length || !old.every((block, index) => sameKind(block, now[index]))) return;
    old.forEach((block, index) => {
      const { node, text, start, end } = now[index]!;
      if (text !== block.text) match(block.node, node);
      else if (text && copies.get(text) === 1) kept.push({ start, end, shift: block.start - start });
    });
  };
  try {
    const [before, after] = [parseLike(file, file.text), parseLike(file, rewritten)];
    if (before && after) {
      count(before);
      match(before, after);
    }
  } catch {
    return () => undefined;
  }
  return (from, to) => {
    const block = kept.find(({ start, end }) => from >= start && to <= end);
    return block && { from: from + block.shift, to: to + block.shift };
  };
}

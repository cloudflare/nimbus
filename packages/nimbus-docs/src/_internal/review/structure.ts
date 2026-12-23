import { parseLike, type MdastNode } from "./lookup.js";
import { COMPONENTS, ITEM_PARENTS } from "./registry.js";
import type { ReviewFile } from "./state.js";

type Node = MdastNode & { name?: string | null };

interface Found {
  node: Node;
  parent: Node;
  index: number;
  path: number[];
}

const startOf = (node: Node) => node.position?.start.offset ?? -1;
const endOf = (node: Node) => node.position?.end.offset ?? -1;

function findExact(tree: Node, start: number, end: number): Found | undefined {
  const search = (parent: Node, path: number[]): Found | undefined => {
    const children = (parent.children as Node[] | undefined) ?? [];
    for (let index = 0; index < children.length; index++) {
      const child = children[index]!;
      if (startOf(child) === start && endOf(child) === end) return { node: child, parent, index, path };
      if (startOf(child) <= start && endOf(child) >= end) {
        const inner = search(child, [...path, index]);
        if (inner) return inner;
      }
    }
    return undefined;
  };
  return search(tree, []);
}

function findItem(tree: Node, start: number, end: number): Found | undefined {
  let best: Found | undefined;
  const search = (parent: Node, path: number[]) => {
    ((parent.children as Node[] | undefined) ?? []).forEach((child, index) => {
      if (startOf(child) > start || endOf(child) < end) return;
      if (child.type === "mdxJsxFlowElement" && child.name && ITEM_PARENTS[child.name] && parent.type === "mdxJsxFlowElement" && parent.name === ITEM_PARENTS[child.name])
        best = { node: child, parent, index, path };
      search(child, [...path, index]);
    });
  };
  search(tree, []);
  return best;
}

const childAt = (tree: Node, path: number[]) => path.reduce<Node | undefined>((node, index) => (node?.children as Node[] | undefined)?.[index], tree);

function linePrefix(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const prefix = text.slice(lineStart, offset);
  return /^[ \t>]*$/.test(prefix) ? prefix : "";
}

function indent(template: string, prefix: string, eol: string): string {
  const blank = prefix.replace(/[ \t]+$/, "");
  return template
    .split("\n")
    .map((line, index) => (index === 0 ? line : line ? prefix + line : blank))
    .join(eol);
}

type Range = { start: number; end: number };
export type Relocation = [start: number, end: number, to: number][];

export type StructureResult =
  | { status: "saved"; text: string; anchor?: Range; added?: Range; sibling?: boolean; map?: Relocation }
  | { status: "refused" | "stale"; reason?: string };

function verify(file: ReviewFile, text: string, path: number[], index: number, name: string, before: number): boolean {
  try {
    const tree = parseLike(file, text) as Node | undefined;
    const parent = tree && (path.length ? childAt(tree, path) : tree);
    const children = (parent?.children as Node[] | undefined) ?? [];
    const inserted = children[index];
    return children.length === before + 1 && inserted?.type === "mdxJsxFlowElement" && inserted.name === name;
  } catch {
    return false;
  }
}

const SKIPPABLE = new Set(["mdxJsxFlowElement", "mdxFlowExpression", "html", "containerDirective"]);

export function insertComponent(file: ReviewFile, name: string, anchor: { start: number; end: number; side?: "after" | "before"; skip?: number } | null): StructureResult {
  const entry = COMPONENTS[name];
  if (!entry?.template || !file.path.endsWith(".mdx")) return { status: "refused" };
  const tree = parseLike(file, file.text) as Node | undefined;
  if (!tree) return { status: "refused" };
  const eol = file.text.includes("\r\n") ? "\r\n" : "\n";
  let text: string;
  let path: number[];
  let index: number;
  let before: number;
  let moved = anchor ? { start: anchor.start, end: anchor.end } : undefined;
  let at: number;
  if (anchor) {
    const found = findExact(tree, anchor.start, anchor.end);
    if (!found) return { status: "stale" };
    const prefix = linePrefix(file.text, anchor.start);
    const blank = prefix.replace(/[ \t]+$/, "");
    if (anchor.side === "before") {
      const inserted = `${indent(entry.template, prefix, eol)}${eol}${blank}${eol}${prefix}`;
      text = `${file.text.slice(0, anchor.start)}${inserted}${file.text.slice(anchor.start)}`;
      moved = { start: anchor.start + inserted.length, end: anchor.end + inserted.length };
      index = found.index;
      at = anchor.start;
    } else {
      const siblings = (found.parent.children as Node[] | undefined) ?? [];
      let last = found.index;
      while (last - found.index < (anchor.skip ?? 0) && SKIPPABLE.has(siblings[last + 1]?.type ?? "") && siblings[last + 1]!.position) last++;
      const end = last === found.index ? anchor.end : endOf(siblings[last]!);
      const tail = file.text.slice(end);
      const tight = /^[ \t]*\r?\n(?![ \t>]*\r?\n)/.test(tail) && tail.trim().length > 0;
      const insertion = `${eol}${blank}${eol}${prefix}${indent(entry.template, prefix, eol)}${tight ? `${eol}${blank}` : ""}`;
      text = file.text.slice(0, end) + insertion + tail;
      index = last + 1;
      at = end + eol.length * 2 + blank.length + prefix.length;
    }
    path = found.path;
    before = ((found.parent.children as Node[] | undefined) ?? []).length;
  } else {
    const body = file.text.replace(/\s*$/, "");
    text = `${body}${eol}${eol}${indent(entry.template, "", eol)}${eol}`;
    path = [];
    before = ((tree.children as Node[] | undefined) ?? []).length;
    index = before;
    at = body.length + eol.length * 2;
  }
  const added = { start: at, end: at + indent(entry.template, linePrefix(text, at), eol).length };
  return verify(file, text, path, index, name, before) ? { status: "saved", text, anchor: moved, added } : { status: "refused", reason: "verify" };
}

export function itemOf(file: ReviewFile, start: number, end: number): { item: string; label: string } | null {
  const tree = parseLike(file, file.text) as Node | undefined;
  const found = tree && findItem(tree, start, end);
  if (!found?.node.name) return null;
  return { item: found.node.name, label: COMPONENTS[found.node.name]?.label ?? found.node.name };
}

function enclosing(tree: Node, start: number, end: number): Found[] {
  const chain: Found[] = [];
  const search = (parent: Node, path: number[]) => {
    const children = (parent.children as Node[] | undefined) ?? [];
    const index = children.findIndex((child) => startOf(child) >= 0 && startOf(child) <= start && endOf(child) >= end);
    if (index < 0) return;
    const child = children[index]!;
    if (child.type === "mdxJsxFlowElement") chain.push({ node: child, parent, index, path });
    search(child, [...path, index]);
  };
  search(tree, []);
  return chain;
}

const shape = (node: Node | undefined) => ((node?.children as Node[] | undefined) ?? []).map((child) => `${child.type}:${child.name ?? ""}`);

function cut(text: string, start: number, end: number): string {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  if (!/^[ \t>]*$/.test(text.slice(lineStart, start))) return text.slice(0, start) + text.slice(end);
  const before = text.slice(0, lineStart);
  let after = text.slice(end).replace(/^[ \t]*(\r?\n|$)/, "");
  const blankBefore = /(^|\n)[ \t>]*\r?\n$/.test(before);
  const lastChild = !after.trim() || /^[ \t>]*<\//.test(after);
  if (lastChild) return (blankBefore ? before.replace(/[ \t>]*\r?\n$/, "") : before) + after;
  if (blankBefore || !before.trim()) after = after.replace(/^[ \t>]*\r?\n/, "");
  return before + after;
}

export type RemoveTarget = { start: number; end: number } & ({ within: "item" | "component"; up?: number } | { side: "after" | "before"; skip: number });

export function removeComponent(file: ReviewFile, target: RemoveTarget): StructureResult {
  if (!file.path.endsWith(".mdx")) return { status: "refused" };
  const tree = parseLike(file, file.text) as Node | undefined;
  if (!tree) return { status: "refused" };
  let found: Found | undefined;
  if ("within" in target) {
    const chain = enclosing(tree, target.start, target.end);
    const at = chain.length - 1 - (target.up ?? 0);
    const inner = chain[at];
    const outer = chain[at - 1];
    const isItem = Boolean(inner?.node.name && outer && ITEM_PARENTS[inner.node.name] === outer.node.name);
    if (target.within === "component") found = isItem ? outer : inner;
    else if (isItem) found = shape(outer!.node).filter((entry) => entry === `mdxJsxFlowElement:${inner!.node.name}`).length > 1 ? inner : outer;
  } else {
    const anchor = findExact(tree, target.start, target.end);
    if (!anchor) return { status: "stale" };
    const siblings = (anchor.parent.children as Node[] | undefined) ?? [];
    const step = target.side === "after" ? 1 : -1;
    const index = anchor.index + step * (1 + target.skip);
    const between = siblings.slice(Math.min(anchor.index, index) + 1, Math.max(anchor.index, index));
    if (siblings[index] && between.every((node) => SKIPPABLE.has(node.type))) found = { node: siblings[index]!, parent: anchor.parent, index, path: anchor.path };
  }
  if (!found || found.node.type !== "mdxJsxFlowElement" || startOf(found.node) < 0) return { status: "stale" };
  const text = cut(file.text, startOf(found.node), endOf(found.node));
  const expected = shape(found.parent).filter((_, index) => index !== found.index);
  try {
    const after = parseLike(file, text) as Node | undefined;
    const parent = after && (found.path.length ? childAt(after, found.path) : after);
    if (!parent || shape(parent).join("|") !== expected.join("|")) return { status: "refused", reason: "verify" };
  } catch {
    return { status: "refused", reason: "verify" };
  }
  const parentName = found.parent.type === "mdxJsxFlowElement" ? String(found.parent.name) : "";
  return { status: "saved", text, sibling: Boolean(parentName) && ITEM_PARENTS[String(found.node.name)] === parentName };
}

export type BlockRef = { start: number; end: number; inner?: boolean; side?: "after" | "before"; skip?: number };

function rootIndex(tree: Node, ref: BlockRef): number {
  const children = (tree.children as Node[] | undefined) ?? [];
  if (ref.inner) return children.findIndex((child) => startOf(child) >= 0 && startOf(child) <= ref.start && endOf(child) >= ref.end);
  const exact = children.findIndex((child) => startOf(child) === ref.start && endOf(child) === ref.end);
  if (exact < 0 || !ref.side) return exact;
  const index = exact + (ref.side === "after" ? 1 : -1) * (1 + (ref.skip ?? 0));
  const between = children.slice(Math.min(exact, index) + 1, Math.max(exact, index));
  return children[index] && between.every((node) => SKIPPABLE.has(node.type)) ? index : -1;
}

const oneBlock = (node: Node | undefined) => node?.type === "containerDirective" || (node?.type === "mdxJsxFlowElement" && typeof node.name === "string" && Object.hasOwn(COMPONENTS, node.name));

function plainRef(tree: Node, ref: BlockRef, index: number) {
  const children = (tree.children as Node[] | undefined) ?? [];
  if (ref.inner) return oneBlock(children[index]);
  if (!ref.side) return true;
  const exact = children.findIndex((child) => startOf(child) === ref.start && endOf(child) === ref.end);
  return (index < exact ? children.slice(index, exact) : children.slice(exact + 1, index + 1)).every(oneBlock);
}

const unplaced = (node: Node) => JSON.stringify(node, (key, value) => (key === "position" ? undefined : value));

const defines = (node: Node): boolean => node.type === "definition" || node.type === "footnoteDefinition" || ((node.children as Node[] | undefined) ?? []).some(defines);

export function moveBlock(file: ReviewFile, block: BlockRef, beside: BlockRef, side: "after" | "before"): StructureResult {
  const tree = parseLike(file, file.text) as Node | undefined;
  if (!tree) return { status: "refused" };
  const children = (tree.children as Node[] | undefined) ?? [];
  const from = rootIndex(tree, block);
  const to = rootIndex(tree, beside);
  if (from < 0 || to < 0) return { status: "stale" };
  if (from === to) return { status: "refused" };
  const moved = children[from]!;
  const eol = file.text.includes("\r\n") ? "\r\n" : "\n";
  const source = file.text.slice(startOf(moved), endOf(moved));
  const without = cut(file.text, startOf(moved), endOf(moved));
  const shift = to > from ? file.text.length - without.length : 0;
  const at = (side === "before" ? startOf(children[to]!) : endOf(children[to]!)) - shift;
  const text = side === "before" ? `${without.slice(0, at)}${source}${eol}${eol}${without.slice(at)}` : `${without.slice(0, at)}${eol}${eol}${source}${without.slice(at)}`;
  const rest = shape(tree).filter((_, index) => index !== from);
  const landing = (to > from ? to - 1 : to) + (side === "after" ? 1 : 0);
  const expected = [...rest.slice(0, landing), shape(tree)[from]!, ...rest.slice(landing)];
  let after: Node | undefined;
  try {
    after = parseLike(file, text) as Node | undefined;
    if (!after || shape(after).join("|") !== expected.join("|")) return { status: "refused", reason: "verify" };
    const landed = (after.children as Node[])[landing]!;
    if (text.slice(startOf(landed), endOf(landed)) !== source) return { status: "refused", reason: "verify" };
  } catch {
    return { status: "refused", reason: "verify" };
  }
  const placed = after.children as Node[];
  const pairs = children.map((child, index) => {
    const rank = index < from ? index : index - 1;
    return [child, placed[index === from ? landing : rank < landing ? rank : rank + 1]!] as const;
  });
  const map: Relocation = pairs.map(([child, next]) => [startOf(child), endOf(child), startOf(next)]);
  const exact =
    map.every(([start, end, to]) => start >= 0 && to >= 0 && file.text.slice(start, end) === text.slice(to, to + end - start)) &&
    pairs.every(([child, next]) => unplaced(child) === unplaced(next));
  return { status: "saved", text, ...(exact && !defines(moved) && plainRef(tree, block, from) && plainRef(tree, beside, to) ? { map } : {}) };
}

export function insertItem(file: ReviewFile, start: number, end: number): StructureResult {
  const tree = parseLike(file, file.text) as Node | undefined;
  const found = tree && findItem(tree, start, end);
  const entry = found?.node.name ? COMPONENTS[found.node.name] : undefined;
  if (!found || !entry?.template) return { status: "refused" };
  const eol = file.text.includes("\r\n") ? "\r\n" : "\n";
  const itemStart = startOf(found.node);
  const itemEnd = endOf(found.node);
  const prefix = linePrefix(file.text, itemStart);
  const block = indent(entry.template, prefix, eol);
  const text = `${file.text.slice(0, itemEnd)}${eol}${prefix}${block}${file.text.slice(itemEnd)}`;
  const before = ((found.parent.children as Node[] | undefined) ?? []).length;
  const at = itemEnd + eol.length + prefix.length;
  return verify(file, text, [...found.path], found.index + 1, found.node.name!, before) ? { status: "saved", text, added: { start: at, end: at + block.length } } : { status: "refused", reason: "verify" };
}

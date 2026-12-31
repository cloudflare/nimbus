import { fillBlocks, fillDefinition, insertBlocks, patchUnit, type PatchNode } from "./block-patch.js";
import { featuresOf, parseLike, type MdastNode } from "./lookup.js";
import { diffHunks, type Hunk } from "./offset-map.js";
import { TEXT_HOLDERS } from "./registry.js";
import { reviewFileById, textAt } from "./state.js";

export interface ApplyOp {
  file: number;
  replace: [number, number][];
  anchor?: { start: number; end: number; side: "after" | "before"; node?: PatchNode; skip?: number };
  before: PatchNode[];
  after: PatchNode[];
}

function occurrences(text: string, part: string): number {
  let count = 0;
  for (let at = text.indexOf(part); at !== -1 && count < 2; at = text.indexOf(part, at + 1)) count++;
  return count;
}

function rebase(ranges: [number, number][], hunks: Hunk[] | null, previous: string | undefined): [number, number][] | undefined {
  if (!hunks || previous === undefined) return ranges;
  const moved: [number, number][] = [];
  for (const [start, end] of ranges) {
    if (hunks.some((hunk) => hunk.fromStart <= end && hunk.fromEnd >= start)) return undefined;
    if (occurrences(previous, previous.slice(start, end)) > 1) return undefined;
    const shift = hunks.filter((hunk) => hunk.fromEnd < start).reduce((sum, hunk) => sum + (hunk.toEnd - hunk.toStart) - (hunk.fromEnd - hunk.fromStart), 0);
    moved.push([start + shift, end + shift]);
  }
  return moved;
}

export interface Shift {
  start: number;
  end: number;
  delta: number;
  ranges: [number, number][];
  op?: number;
  slot?: number;
}

export type ApplyResult =
  | { status: "saved"; path: string; text: string; partial: boolean; outside: Shift[]; ops: Shift[] }
  | { status: "stale" | "refused" | "unknown" | "unverified"; reason?: string };

const STANDARD = new Set(["text", "emphasis", "strong", "delete", "inlineCode", "link", "image", "break", "linkReference", "imageReference"]);
const TYPOGRAPHY: [RegExp, string][] = [
  [/[‘’]/g, "'"],
  [/[“”]/g, '"'],
  [/—/g, "---"],
  [/–/g, "--"],
  [/…/g, "..."],
  [/ /g, " "],
];

type Node = MdastNode & Record<string, unknown>;

function definitionsOf(tree: Node): Map<string, { url: string; title: string | null }> {
  const map = new Map<string, { url: string; title: string | null }>();
  const walk = (node: Node) => {
    if (node.type === "definition") map.set(String(node.identifier).toLowerCase(), { url: String(node.url), title: (node.title as string | null) ?? null });
    (node.children as Node[] | undefined)?.forEach(walk);
  };
  walk(tree);
  return map;
}

function normalize(nodes: Node[], definitions: Map<string, { url: string; title: string | null }>, phrasing = false): unknown[] {
  const one = (node: Node, inPhrasing: boolean): unknown => {
    if (node.type === "nbrIsland") return { type: "island" };
    if (inPhrasing && !STANDARD.has(node.type)) return { type: "island" };
    const { position, data, ...rest } = node as Node & { data?: unknown };
    void position;
    void data;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest))
      if (value !== undefined && value !== null && key !== "children" && (key !== "spread" || node.type === "list")) out[key] = value;
    if (node.type === "linkReference" || node.type === "imageReference") {
      const definition = definitions.get(String(node.identifier).toLowerCase());
      out.type = node.type === "linkReference" ? "link" : "image";
      out.url = definition?.url ?? "";
      if (definition?.title) out.title = definition.title;
      delete out.identifier;
      delete out.label;
      delete out.referenceType;
    }
    if (out.type === "image" && !out.alt) delete out.alt;
    if (node.type === "list") out.spread = Boolean(node.spread) || (node.children as Node[]).some((item) => item.spread);
    if (typeof out.value === "string" && node.type === "text") out.value = typography(out.value).replace(/\s+/g, " ");
    if (typeof out.value === "string" && node.type === "inlineCode") out.value = out.value.replace(/\s+/g, " ");
    if (node.children) {
      const merged: unknown[] = [];
      const childPhrasing = inPhrasing || PHRASING_PARENTS.has(node.type);
      for (const [index, original] of (node.children as Node[]).entries()) {
        const child = one(original, childPhrasing);
        const previous = (node.children as Node[])[index - 1];
        if (previous?.type === "mdxJsxTextElement" && previous.name === "br" && original.type === "text") (child as { value: string }).value = (child as { value: string }).value.trimStart();
        const last = merged.at(-1) as { type?: string; value?: string } | undefined;
        const current = child as { type?: string; value?: string };
        if (current.type === "text" && last?.type === "text") last.value = (last.value ?? "") + current.value;
        else merged.push(child);
      }
      out.children = merged.filter((child) => !((child as { type?: string; value?: string }).type === "text" && !(child as { value?: string }).value));
      if (PHRASING_BLOCKS.has(node.type)) out.children = runs(out.children as Run[]);
    }
    return out;
  };
  return nodes.map((node) => one(node, phrasing));
}

export const typography = (text: string) => TYPOGRAPHY.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);

const PHRASING_BLOCKS = new Set(["paragraph", "heading", "tableCell"]);
const PHRASING_PARENTS = new Set([...PHRASING_BLOCKS, "emphasis", "strong", "delete", "link", "linkReference"]);

type Run = { type: string; value?: string; children?: Run[]; marks?: string[]; url?: string };

/** Text as the reader sees it: each piece with its formatting, whichever way round the file nests that formatting. */
function runs(nodes: Run[]): Run[] {
  const join = (pieces: Run[]) => {
    const out: Run[] = [];
    for (const piece of pieces) {
      const last = out.at(-1);
      if (piece.type === "text" && last?.type === "text" && String(last.marks) === String(piece.marks)) out[out.length - 1] = { ...last, value: `${last.value}${piece.value}` };
      else out.push(piece);
    }
    return out;
  };
  const flat = (node: Run, marks: string[]): Run[] => {
    if (!node.children) return [{ ...node, marks }];
    const { children, ...mark } = node;
    return children.flatMap((child) => flat(child, [...new Set([...marks, JSON.stringify(mark)])].sort()));
  };
  const bare = (run: Run): Run => {
    const text = run.value;
    const named = (mark: string) => {
      const { type, url } = JSON.parse(mark) as Run;
      return type === "link" && ["", "http://", "https://", "mailto:"].some((scheme) => typography(url ?? "") === `${scheme}${text}`);
    };
    return run.type === "text" ? { ...run, marks: run.marks!.filter((mark) => !named(mark)) } : run;
  };
  return join(join(nodes.flatMap((node) => flat(node, []))).map(bare));
}

function specials(nodes: Node[]): Node[] {
  const out: Node[] = [];
  const walk = (node: Node, inPhrasing: boolean) => {
    if (inPhrasing && !STANDARD.has(node.type)) {
      out.push(node);
      return;
    }
    const phrasing = inPhrasing || PHRASING_PARENTS.has(node.type);
    (node.children as Node[] | undefined)?.forEach((child) => walk(child, phrasing));
  };
  nodes.forEach((node) => walk(node, false));
  return out;
}

function placeholders(nodes: PatchNode[]): PatchNode[] {
  const out: PatchNode[] = [];
  const walk = (node: PatchNode) => {
    if (node.type === "nbrIsland") out.push(node);
    node.children?.forEach(walk);
  };
  nodes.forEach(walk);
  return out;
}

const lineEnds = new WeakMap<Node, string>();

/** Notes the whitespace after each `<br/>`, which a browser drops, so an edit nearby can put it back. */
function noteLineEnds(nodes: Node[]): void {
  for (const node of nodes) {
    const children = (node.children as Node[] | undefined) ?? [];
    children.forEach((child, index) => {
      const next = children[index + 1];
      if (child.type === "mdxJsxTextElement" && child.name === "br" && next?.type === "text") lineEnds.set(child, /^\s*/.exec(String(next.value))![0]);
    });
    noteLineEnds(children);
  }
}

function withLineEnds(children: PatchNode[]): PatchNode[] {
  return children.flatMap((child, index) => {
    const end = index > 0 ? lineEnds.get(children[index - 1] as Node) : undefined;
    if (!end) return [child];
    return child.type === "text" ? [{ ...child, value: end + String(child.value).trimStart() }] : [{ type: "text", value: end }, child];
  });
}

const images = (nodes: PatchNode[]): PatchNode[] => nodes.flatMap((node) => (/^image(Reference)?$/.test(node.type) ? [node] : images(node.children ?? [])));

/** Swaps each image on the page for the one in the file, whose address differs once Astro optimises it. */
function withFileImages(nodes: PatchNode[], known: Map<string, Node>): PatchNode[] {
  return nodes.map((node) => {
    if (node.type !== "image") return node.children ? { ...node, children: withFileImages(node.children, known) } : node;
    const { key, ...image } = node;
    return (known.get(`image ${key}`) as PatchNode | undefined) ?? (image as PatchNode);
  });
}

function pairImages(shown: PatchNode[], originals: Node[]): Map<string, Node> {
  const [page, file] = [images(shown), images(originals as PatchNode[])];
  const pairs = page.flatMap((image, index) => (image.key && file[index]?.type === "image" && (file[index]!.alt ?? "") === (image.alt ?? "") ? [[`image ${image.key}`, file[index] as Node] as const] : []));
  return new Map(page.length === file.length ? pairs : []);
}

const onlyShown = (nodes: PatchNode[]) => images(nodes).some((image) => /\/(_image\?|@fs\/)/.test(String(image.url)));

const seenIslands = new Map<number, Map<string, Node>>();

function substitute(nodes: PatchNode[], islands: Map<string, Node>, seen?: Map<string, Node>): PatchNode[] | undefined {
  let missing = false;
  const map = (node: PatchNode): PatchNode => {
    if (node.type === "nbrIsland") {
      const original = islands.get(String(node.key)) ?? seen?.get(String(node.key));
      if (!original) missing = true;
      return (original ?? node) as PatchNode;
    }
    if (node.type === "nbrBlockIsland" || node.type === "nbrContainer") missing = true;
    return node.children ? { ...node, children: withLineEnds(node.children.map(map)) } : node;
  };
  const out = nodes.map(map);
  return missing ? undefined : out;
}

interface Located {
  parent: Node;
  index: number;
  count: number;
  path: number[];
}

function emptyElement(tree: Node, at: number): { node: Node; path: number[] } | undefined {
  const search = (node: Node, path: number[]): { node: Node; path: number[] } | undefined => {
    const children = (node.children as Node[] | undefined) ?? [];
    const index = children.findIndex((child) => (child.position?.start.offset ?? Infinity) <= at && (child.position?.end.offset ?? -1) >= at);
    if (index === -1) return (node.type === "mdxJsxFlowElement" || node.type === "footnoteDefinition") && !children.length ? { node, path } : undefined;
    return search(children[index]!, [...path, index]);
  };
  return search(tree, []);
}

function locate(tree: Node, ranges: [number, number][]): Located | undefined {
  const search = (node: Node, path: number[]): Located | undefined => {
    const children = (node.children as Node[] | undefined) ?? [];
    const index = children.findIndex((child) => child.position?.start.offset === ranges[0]![0] && child.position?.end.offset === ranges[0]![1]);
    if (index !== -1) {
      for (let k = 1; k < ranges.length; k++) {
        const child = children[index + k];
        if (!child || child.position?.start.offset !== ranges[k]![0] || child.position?.end.offset !== ranges[k]![1]) return undefined;
      }
      return { parent: node, index, count: ranges.length, path };
    }
    for (let k = 0; k < children.length; k++) {
      const child = children[k]!;
      const start = child.position?.start.offset ?? -1;
      const end = child.position?.end.offset ?? -1;
      if (start <= ranges[0]![0] && end >= ranges[0]![1]) {
        const found = search(child, [...path, k]);
        if (found) return found;
      }
    }
    return undefined;
  };
  return search(tree, []);
}

const SAFE_URL = /^(https?:\/\/|mailto:|\/|#|\.{1,2}\/|(?![a-z][a-z0-9+.-]*:)[^\s]*$)/i;

function unsafeLinks(nodes: PatchNode[]): boolean {
  return nodes.some((node) => {
    if (node.type === "link" || node.type === "image" || node.type === "definition") {
      const url = String(node.url ?? "");
      if (/[\u0000-\u001f\u007f]/.test(url) || !SAFE_URL.test(url.trim())) return true;
    }
    return node.children ? unsafeLinks(node.children) : false;
  });
}

const SKIPPABLE = new Set(["mdxJsxFlowElement", "mdxFlowExpression", "html", "containerDirective"]);

const EDITABLE = new Set([
  "paragraph",
  "heading",
  "blockquote",
  "list",
  "listItem",
  "code",
  "thematicBreak",
  "table",
  "tableRow",
  "tableCell",
  "text",
  "emphasis",
  "strong",
  "delete",
  "inlineCode",
  "break",
  "link",
  "image",
  "nbrIsland",
  "nbrBlockIsland",
  "nbrContainer",
]);

function foreign(nodes: PatchNode[]): boolean {
  return nodes.some((node) => !EDITABLE.has(node.type) || (node.children ? foreign(node.children) : false));
}

const childAt = (tree: Node, path: number[]) => path.reduce<Node | undefined>((node, index) => (node?.children as Node[] | undefined)?.[index], tree);

export function applyOps(fileId: number, input: ApplyOp[], base?: string): ApplyResult {
  let ops = input;
  const file = reviewFileById(fileId);
  if (!file) return { status: "unknown" };
  let hunks: Hunk[] | null = null;
  const previous = base !== undefined && base !== file.rev ? textAt(base) : undefined;
  if (base !== undefined && base !== file.rev) {
    hunks = previous === undefined ? null : (diffHunks(previous, file.text) ?? null);
    if (!hunks) return { status: "stale", reason: "content" };
  }
  const outside = (hunks ?? []).map(
    (hunk): Shift => ({
      start: hunk.fromStart,
      end: hunk.fromEnd,
      delta: hunk.toEnd - hunk.toStart - (hunk.fromEnd - hunk.fromStart),
      ranges: [[hunk.toStart, hunk.toEnd]],
    }),
  );
  if (ops.some((op) => !Array.isArray(op.after) || foreign(op.after))) return { status: "refused", reason: "node" };
  const mdx = file.path.endsWith(".mdx");
  const tree = parseLike(file, file.text) as Node | undefined;
  if (!tree) return { status: "unverified" };
  const definitions = definitionsOf(tree);
  const seen = seenIslands.get(fileId) ?? new Map<string, Node>();
  seenIslands.set(fileId, seen);
  if (featuresOf(file)?.smartPunctuation !== false) {
    const plain = (nodes: PatchNode[]): PatchNode[] =>
      nodes.map((node) => ({
        ...node,
        ...(node.type === "text" && typeof node.value === "string" ? { value: typography(node.value) } : {}),
        ...(node.children ? { children: plain(node.children) } : {}),
      }));
    ops = ops.map((op) => ({ ...op, before: plain(op.before), after: plain(op.after) }));
  }

  type Planned = {
    op: ApplyOp;
    located: Located;
    start: number;
    end: number;
    before: PatchNode[];
    after: PatchNode[];
    unitBefore: PatchNode[];
    insert?: { at: number; anchorStart: number; nodes: PatchNode[] };
    fill?: { element: number; close: number; definition: boolean };
  };
  const planned: Planned[] = [];
  for (const op of ops) {
    const [slot] = op.replace.length === 1 ? op.replace : [];
    if (slot && slot[0] === slot[1]) {
      const at = hunks && previous !== undefined ? (hunks.some((hunk) => hunk.fromStart <= slot[0] && hunk.fromEnd >= slot[0]) ? undefined : slot[0] + hunks.filter((hunk) => hunk.fromEnd < slot[0]).reduce((sum, hunk) => sum + (hunk.toEnd - hunk.toStart) - (hunk.fromEnd - hunk.fromStart), 0)) : slot[0];
      const empty = at === undefined ? undefined : emptyElement(tree, at);
      if (!empty) return { status: "stale", reason: "content" };
      const after = substitute(op.after, new Map(), seen);
      if (!after?.length) return { status: "refused", reason: "island" };
      const element = empty.node.position!.start.offset!;
      const definition = empty.node.type === "footnoteDefinition";
      const close = definition ? empty.node.position!.end.offset! : file.text.lastIndexOf("</", empty.node.position!.end.offset! - 1);
      if (close <= element) return { status: "refused", reason: "empty" };
      planned.push({ op, located: { parent: empty.node, index: 0, count: 0, path: empty.path }, start: close, end: close, before: [], after, unitBefore: [], fill: { element, close, definition } });
    } else if (op.replace.length) {
      const moved = rebase(op.replace, hunks, previous);
      if (!moved) return { status: "stale", reason: "content" };
      op.replace = moved;
      const located = locate(tree, op.replace);
      const originals = located ? (located.parent.children as Node[]).slice(located.index, located.index + located.count) : [];
      const pictures = pairImages(op.before, originals);
      for (const [key, node] of pictures) seen.set(key, node);
      op.before = withFileImages(op.before, pictures);
      op.after = withFileImages(op.after, new Map([...seen, ...pictures]));
      if (!located || JSON.stringify(normalize(originals, definitions)) !== JSON.stringify(normalize(op.before as Node[], definitions))) return { status: base === file.rev ? "refused" : "stale", reason: "content" };
      const marks = specials(originals);
      noteLineEnds(originals);
      const holes = placeholders(op.before);
      if (marks.length !== holes.length) return { status: "stale", reason: "islands" };
      const islands = new Map(holes.map((hole, index) => [String(hole.key), marks[index]!]));
      for (const [key, node] of islands) seen.set(key, node);
      const before = substitute(op.before, islands);
      const after = substitute(op.after, islands, seen);
      if (!before || !after) return { status: "refused", reason: "island" };
      planned.push({ op, located, start: op.replace[0]![0], end: op.replace.at(-1)![1], before, after, unitBefore: before });
    } else if (op.anchor) {
      if (op.anchor.node?.type === "eof") {
        const children = (tree.children as Node[]).filter((child) => child.position && child.type !== "yaml" && child.type !== "toml");
        const last = children.at(-1);
        if (!last) return { status: "refused", reason: "empty" };
        op.anchor = { start: last.position!.start.offset!, end: last.position!.end.offset!, side: "after", node: last as PatchNode };
      } else {
        const [moved] = rebase([[op.anchor.start, op.anchor.end]], hunks, previous) ?? [];
        if (!moved) return { status: "stale", reason: "anchor" };
        op.anchor = { ...op.anchor, start: moved[0], end: moved[1] };
      }
      const located = locate(tree, [[op.anchor.start, op.anchor.end]]);
      if (op.anchor.node && located) {
        const kept = [(located.parent.children as Node[])[located.index]!];
        op.anchor.node = withFileImages([op.anchor.node], pairImages([op.anchor.node], kept))[0]!;
      }
      op.after = withFileImages(op.after, seen);
      const anchorMatches =
        located && (!op.anchor.node || JSON.stringify(normalize([(located.parent.children as Node[])[located.index]!], definitions)) === JSON.stringify(normalize([op.anchor.node as Node], definitions)));
      if (!located || !anchorMatches) return { status: "stale", reason: "anchor" };
      const wanted = op.anchor.side === "after" ? Math.max(0, Math.floor(Number(op.anchor.skip ?? 0))) : 0;
      const siblings = located.parent.children as Node[];
      const kept = [siblings[located.index]!];
      for (let index = located.index + 1; kept.length <= wanted && index < siblings.length; index++) {
        const sibling = siblings[index]!;
        if (!SKIPPABLE.has(sibling.type) || !sibling.position) break;
        kept.push(sibling);
      }
      if (wanted && kept.length === 1) return { status: "stale", reason: "anchor" };
      if (op.after.some((node) => node.type === "nbrBlockIsland" || node.type === "nbrContainer")) return { status: "refused" };
      const after = substitute(op.after, new Map(), seen);
      if (!after) return { status: "refused", reason: "island" };
      const anchorNodes = kept as PatchNode[];
      const insertAt = kept.at(-1)!.position!.end.offset!;
      planned.push({
        op,
        located: { ...located, count: kept.length },
        start: kept.length > 1 ? insertAt : op.anchor.start,
        end: kept.length > 1 ? insertAt : op.anchor.end,
        before: anchorNodes,
        after: op.anchor.side === "after" ? [...anchorNodes, ...after] : [...after, ...anchorNodes],
        unitBefore: anchorNodes,
        ...(kept.length > 1 ? { insert: { at: insertAt, anchorStart: op.anchor.start, nodes: after } } : {}),
      });
    } else return { status: "refused" };
  }

  planned.sort((a, b) => b.start - a.start);
  for (let k = 1; k < planned.length; k++) if (planned[k]!.end > planned[k - 1]!.start) return { status: "refused", reason: "overlap" };

  let text = file.text;
  let failed = 0;
  const results: { op: number; start: number; end: number; delta: number; count: number; located: Located; newEnd: number }[] = [];
  for (const plan of planned) {
    if (unsafeLinks(plan.after) || onlyShown(plan.after)) {
      failed++;
      continue;
    }
    const current = parseLike(file, text) as Node | undefined;
    if (!current) return { status: "unverified" };
    const parent = childAt(current, plan.located.path);
    if (!parent) return { status: "stale" };
    const expectedChildren = [...(parent.children as Node[])];
    expectedChildren.splice(plan.located.index, plan.located.count, ...(plan.after as Node[]));
    const expected = JSON.stringify(normalize(expectedChildren, definitions));
    const candidates = plan.fill?.definition
      ? fillDefinition(text, plan.fill.close, plan.after, mdx)
      : plan.fill
      ? fillBlocks(text, plan.fill.element, plan.fill.close, plan.after, mdx)
      : plan.insert
      ? insertBlocks(text, plan.insert.at, plan.insert.anchorStart, plan.insert.nodes, mdx)
      : patchUnit(text, plan.start, plan.end, plan.unitBefore, plan.after, mdx);
    let chosen: string | undefined;
    for (const candidate of candidates) {
      let reparsed: Node | undefined;
      try {
        reparsed = parseLike(file, candidate) as Node | undefined;
      } catch {
        continue;
      }
      const reparsedParent = reparsed && childAt(reparsed, plan.located.path);
      if (reparsedParent && JSON.stringify(normalize(reparsedParent.children as Node[], definitionsOf(reparsed!))) === expected) {
        chosen = candidate;
        break;
      }
    }
    if (chosen === undefined) {
      failed++;
      continue;
    }
    const delta = chosen.length - text.length;
    results.push({ op: ops.indexOf(plan.op), start: plan.start, end: plan.end, delta, count: plan.after.length, located: plan.located, newEnd: plan.end + delta });
    text = chosen;
  }

  if (!results.length) return { status: "refused", reason: "verify" };
  const final = parseLike(file, text) as Node | undefined;
  const placed = (result: (typeof results)[number]) => {
    const path = [...result.located.path];
    let index = result.located.index;
    for (const other of results) {
      const growth = other.count - other.located.count;
      if (other === result || !growth) continue;
      const depth = other.located.path.length;
      if (!other.located.path.every((step, k) => step === result.located.path[k])) continue;
      if (depth === path.length) {
        if (other.located.index < result.located.index) index += growth;
      } else if (depth < path.length && other.located.index < result.located.path[depth]!) path[depth]! += growth;
    }
    return { path, index };
  };
  const out = results.map((result) => {
    const { path, index } = placed(result);
    const parent = final && childAt(final, path);
    const children = ((parent?.children as Node[] | undefined) ?? []).slice(index, index + result.count);
    const bare = !(parent?.children as Node[] | undefined)?.length;
    const emptied = parent?.type === "mdxJsxFlowElement" && bare && TEXT_HOLDERS.has(String(parent.name));
    const slot = emptied ? text.lastIndexOf("</", parent.position!.end.offset! - 1) : parent?.type === "footnoteDefinition" && bare ? parent.position!.end.offset! : -1;
    return {
      op: result.op,
      start: result.start,
      end: result.end,
      delta: result.delta,
      ranges: children.map((child) => [child.position!.start.offset!, child.position!.end.offset!] as [number, number]),
      ...(slot > parent!.position!.start.offset! ? { slot } : {}),
    };
  });
  return { status: "saved", path: file.path, text, ops: out, outside, partial: failed > 0 };
}

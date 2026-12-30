import { mdxToMdast, type Features, type MdastNode } from "satteri";
import { createOffsetMap } from "./review/offset-map.js";

export type AsideType = "note" | "tip" | "caution" | "danger";
export interface AdmonitionTransformOptions {
  typeAliases?: Record<string, AsideType>;
}
const TYPES: Record<string, AsideType> = {
  note: "note",
  info: "note",
  tip: "tip",
  caution: "caution",
  warning: "caution",
  important: "caution",
  danger: "danger",
};
const LITERAL = new Set(["pre", "code", "script", "style", "textarea"]);
const childrenOf = (node: MdastNode): MdastNode[] =>
  "children" in node ? (node.children as MdastNode[]) : [];

/** Native directive parsing with a small adapter for Nimbus's plain-title contract. */
export function parseAdmonitions(
  source: string,
  options: AdmonitionTransformOptions = {},
  features: Features = {},
  restore: { restorePositions?: boolean } = {},
): Extract<MdastNode, { type: "root" }> {
  const types = { ...TYPES, ...options.typeAliases };
  const typeOf = (name: string) =>
    Object.hasOwn(types, name.toLowerCase())
      ? types[name.toLowerCase()]
      : undefined;
  const parse = (text: string, directive: boolean) =>
    mdxToMdast(text, { features: { ...features, directive } });
  const authored = source;
  const points = source.split("");
  let protectedRanges: [number, number][] = [];
  let originals = new Map<string, MdastNode>();
  const key = (node: MdastNode) =>
    `${node.position?.start.offset}:${node.position?.end.offset}`;
  function nativeParse(): Extract<MdastNode, { type: "root" }> {
    const ordinary = parse(source, false);
    protectedRanges = [];
    originals = new Map();
    function remember(node: MdastNode) {
      originals.set(node.type + key(node), node);
      childrenOf(node).forEach(remember);
    }
    remember(ordinary);
    const colonRanges: [number, number][] = [];
    const definitionRanges: [number, number][] = [];
    function protect(node: MdastNode) {
      if (
        [
          "inlineCode",
          "definition",
          "mdxFlowExpression",
          "mdxTextExpression",
        ].includes(node.type)
      ) {
        const range: [number, number] = [
          node.position!.start.offset!,
          node.position!.end.offset!,
        ];
        protectedRanges.push(range);
        if (node.type === "inlineCode") colonRanges.push(range);
        if (node.type === "definition") definitionRanges.push(range);
      } else {
        if (
          node.type === "mdxJsxFlowElement" ||
          node.type === "mdxJsxTextElement"
        )
          protectedRanges.push([
            node.position!.start.offset!,
            node.position!.end.offset!,
          ]);
        childrenOf(node).forEach(protect);
      }
    }
    protect(ordinary);
    // Use a single code point so native source positions remain valid.
    let markerCode = 0xe000;
    while (source.includes(String.fromCodePoint(markerCode))) markerCode++;
    const marker = String.fromCodePoint(markerCode);
    const masked = [...points];
    for (const [a, b] of colonRanges)
      for (let i = a; i < b; i++) if (masked[i] === ":") masked[i] = marker;
    for (const [a, b] of definitionRanges) {
      let start = a;
      while (start < b) {
        if (masked[start] !== "]" || masked[start + 1] !== ":") {
          start++;
          continue;
        }
        let backslashes = 0;
        for (let i = start - 1; i >= a && masked[i] === "\\"; i--) {
          backslashes++;
        }
        start += backslashes % 2 === 0 ? 2 : 1;
        if (backslashes % 2 === 0) break;
      }
      while (start < b) {
        if (masked[start] !== ":") {
          start++;
          continue;
        }
        let end = start + 1;
        while (end < b && masked[end] === ":") end++;
        if (end - start >= 2) {
          for (let i = start; i < end; i++) masked[i] = marker;
        }
        start = end;
      }
    }
    let bracketCode = markerCode + 1;
    while (source.includes(String.fromCodePoint(bracketCode))) bracketCode++;
    const bracketMarker = String.fromCodePoint(bracketCode);
    for (const token of originals.values()) {
      const { position } = token;
      if (
        position?.start.offset === undefined ||
        position.end.offset === undefined
      )
        continue;
      const a = position.start.offset,
        b = position.end.offset;
      if (token.type === "inlineCode") {
        for (let i = a; i < b; i++)
          if (masked[i] === "]") masked[i] = bracketMarker;
      } else if (
        [
          "mdxJsxTextElement",
          "mdxJsxFlowElement",
          "mdxTextExpression",
          "mdxFlowExpression",
        ].includes(token.type)
      ) {
        let lineStart = a;
        while (lineStart > 0 && !/[\r\n]/.test(points[lineStart - 1]!))
          lineStart--;
        if (
          /^[ \t]*:{3,}[\w-]+\[/.test(points.slice(lineStart, a).join("")) &&
          !/[\r\n]/.test(points.slice(a, b).join(""))
        )
          for (let i = a; i < b; i++) masked[i] = "x";
      }
    }
    const result = parse(masked.join(""), true);
    function restore(value: unknown): unknown {
      if (typeof value === "string")
        return value.replaceAll(marker, ":").replaceAll(bracketMarker, "]");
      if (Array.isArray(value)) return value.map(restore);
      if (value && typeof value === "object")
        for (const key of Object.keys(value))
          (value as Record<string, unknown>)[key] = restore(
            (value as Record<string, unknown>)[key],
          );
      return value;
    }
    return restore(result) as Extract<MdastNode, { type: "root" }>;
  }
  // The installed native directive parser drops CR-only bodies. Keep these
  // files literal until upstream supports standalone CR consistently.
  if (/\r(?!\n)/.test(source))
    return structuredClone(parse(source, false)) as Extract<
      MdastNode,
      { type: "root" }
    >;
  let tree = nativeParse();
  const slice = (node: MdastNode) =>
    points
      .slice(node.position!.start.offset!, node.position!.end.offset!)
      .join("");
  // Native labels allow Markdown/MDX; Aside's existing title is a literal string.
  // Locate just that label, respecting parser-owned inline syntax inside it.
  function header(node: MdastNode) {
    const start = node.position!.start.offset!;
    let end = start + /^:+[\w-]+/.exec(slice(node))![0].length;
    const labelStart = end;
    if (points[end] !== "[") return { end, title: undefined };
    let depth = 1;
    for (end++; end < points.length && !/[\r\n]/.test(points[end]!); end++) {
      const span = protectedRanges.find(
        ([a, b]) => a > labelStart && a <= end && end < b,
      );
      if (span) {
        end = span[1] - 1;
        continue;
      }
      if (points[end] === "\\") {
        end++;
        continue;
      }
      if (points[end] === "[") depth++;
      if (points[end] === "]" && --depth === 0)
        return {
          end: end + 1,
          title: points
            .slice(labelStart + 1, end)
            .join("")
            .trim(),
        };
    }
    return { end: labelStart, title: undefined };
  }

  // Sätteri owns delimiter recognition. Only normalize its recognized opening
  // lines for the legacy `:::note Body :::` / `:::note Body` authoring forms.
  const edits: { start: number; end: number; value: string }[] = [];
  function legacy(node: MdastNode): void {
    if ("name" in node && LITERAL.has(node.name ?? "")) return;
    if (node.type === "containerDirective" && typeOf(node.name)) {
      const raw = slice(node);
      const line = /^[^\r\n]*/.exec(raw)![0];
      const headerLength = header(node).end - node.position!.start.offset!;
      const opening = line.slice(0, headerLength);
      const tail = line.slice(headerLength);
      // Attribute syntax belongs to the native parser, not the legacy body form.
      if (tail.trim() && !tail.trimStart().startsWith("{")) {
        const newline = /\r\n|[\r\n]/.exec(source)?.[0] ?? "\n";
        const start = node.position!.start.offset!;
        let lineStart = start;
        while (lineStart > 0 && !/[\r\n]/.test(points[lineStart - 1]!))
          lineStart--;
        const indent = points
          .slice(lineStart, start)
          .join("")
          .replace(/[^ \t>]/g, " ");
        const body = tail
          .trim()
          .replace(/[ \t]+(:{3,})[ \t]*$/, `${newline}${indent}$1`);
        edits.push({
          start: node.position!.start.offset!,
          end: node.position!.start.offset! + line.length,
          value: `${opening}${newline}${indent}${body}`,
        });
      }
    }
    childrenOf(node).forEach(legacy);
  }
  legacy(tree);
  if (edits.length) {
    for (const edit of edits.sort((a, b) => b.start - a.start))
      points.splice(
        edit.start,
        edit.end - edit.start,
        ...edit.value.split(""),
      );
    source = points.join("");
    tree = nativeParse();
  }
  function literal(node: MdastNode): MdastNode[] {
    const original =
      originals.get(node.type + key(node)) ??
      [...originals.values()].find(
        (candidate) =>
          candidate.type !== "root" && key(candidate) === key(node),
      );
    if (original) return [original];
    const children = childrenOf(parse(slice(node), false));
    function rebase(child: MdastNode) {
      if (child.position)
        for (const point of [child.position.start, child.position.end]) {
          point.offset! += node.position!.start.offset!;
          if (point.line === 1) point.column += node.position!.start.column - 1;
          point.line += node.position!.start.line - 1;
        }
      childrenOf(child).forEach(rebase);
    }
    children.forEach(rebase);
    return children;
  }
  function visit(node: MdastNode): MdastNode[] {
    if ("name" in node && LITERAL.has(node.name ?? ""))
      return features.directive ? [node] : literal(node);
    if (node.type === "containerDirective") {
      const type = typeOf(node.name);
      if (!type) {
        if (!features.directive) return literal(node);
        node.children = node.children.flatMap(visit) as never;
        return [node];
      }
      const { title } = header(node);
      return [
        {
          type: "mdxJsxFlowElement",
          name: "Aside",
          position: node.position,
          attributes: [
            { type: "mdxJsxAttribute", name: "type", value: type },
            ...(title
              ? [
                  {
                    type: "mdxJsxAttribute" as const,
                    name: "title",
                    value: title,
                  },
                ]
              : []),
          ],
          children: node.children
            .filter(
              (child) =>
                child.position!.start.offset! >=
                node.position!.start.offset! +
                  /^[^\r\n]*/.exec(slice(node))![0].length,
            )
            .flatMap(visit) as never,
        },
      ];
    }
    if (node.type === "textDirective")
      return features.directive
        ? [node]
        : (literal(node).flatMap((child) =>
            child.type === "paragraph" ? child.children : [child],
          ) as MdastNode[]);
    if (node.type === "leafDirective")
      return features.directive ? [node] : literal(node);
    if ("children" in node)
      node.children = childrenOf(node).flatMap(visit) as never;
    return [node];
  }
  // Detach native arena identities before inserting into the compiler's tree.
  const root = structuredClone(visit(tree)[0]) as Extract<
    MdastNode,
    { type: "root" }
  >;
  if (restore.restorePositions && source !== authored) restorePositions(root, authored, source);
  return root;
}

function restorePositions(root: MdastNode, authored: string, normalized: string): void {
  const map = createOffsetMap(authored, normalized);
  const lineStarts = [0];
  for (const match of authored.matchAll(/\r\n|\r|\n/g)) lineStarts.push(match.index + match[0].length);
  const lineIndex = (offset: number) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lineStarts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const point = (offset: number) => {
    const line = lineIndex(offset);
    return { offset, line: line + 1, column: offset - lineStarts[line]! + 1 };
  };
  function restore(node: MdastNode): void {
    const position = node.position;
    if (position?.start.offset !== undefined && position.end.offset !== undefined) {
      const start = map?.toOriginal(position.start.offset, "start");
      const end = map?.toOriginal(position.end.offset, "end");
      if (start === undefined || end === undefined || end < start) delete node.position;
      else node.position = { start: point(start), end: point(end) };
    }
    childrenOf(node).forEach(restore);
  }
  restore(root);
}

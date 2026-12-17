import { toMarkdown, type Options } from "mdast-util-to-markdown";
import { gfmToMarkdown } from "mdast-util-gfm";
import { mdxToMarkdown } from "mdast-util-mdx";
import { threeWay } from "./three-way.js";

export interface PatchNode {
  type: string;
  children?: PatchNode[];
  value?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  [key: string]: unknown;
}

export function sourceStyle(source: string): Options {
  const starOnly = !/(^|[^*_\w\\])_[^_\s]/m.test(source);
  return {
    bullet: (/^[ \t>]*([-*+])[ \t]/m.exec(source)?.[1] ?? "-") as "-" | "*" | "+",
    emphasis: starOnly || /(^|[^*\w\\])\*[^*\s]/m.test(source) ? "*" : "_",
    strong: /(^|[^_\w\\])__[^_\s]/m.test(source) && !/\*\*[^*\s]/.test(source) ? "_" : "*",
    fence: /^[ \t]*~~~/m.test(source) && !/^[ \t]*```/m.test(source) ? "~" : "`",
    rule: /^[ \t]*\*\*\*+[ \t]*$/m.test(source) ? "*" : /^[ \t]*___+[ \t]*$/m.test(source) ? "_" : "-",
    listItemIndent: "one",
    resourceLink: true,
  };
}

export function serializeBlocks(nodes: PatchNode[], mdx: boolean, style: Options): string {
  const text = serializeWith(nodes, mdx, style);
  if ((style.emphasis === "_" || style.strong === "_") && /&#x[0-9a-f]+;_|_&#x[0-9a-f]+;/i.test(text)) return serializeWith(nodes, mdx, { ...style, emphasis: "*", strong: "*" });
  return text;
}

function serializeWith(nodes: PatchNode[], mdx: boolean, style: Options): string {
  const table = gfmToMarkdown({ tablePipeAlign: false });
  return toMarkdown({ type: "root", children: nodes } as never, {
    ...style,
    extensions: mdx ? [table, mdxToMarkdown(), { unsafe: [{ character: "i", atBreak: true, after: "mport\\b" }, { character: "e", atBreak: true, after: "xport\\b" }] }] : [table],
  })
    .replace(/\n+$/, "")
    .replace(/\b(https?|ftp)\\:\/\//gi, "$1://")
    .replace(/\bwww\\\./gi, "www.")
    .replace(/(?<![Ww]{2})([Ww])\\\./g, "$1.")
    .replace(/([\w.+-])\\@([\w-]+\.)/g, "$1@$2");
}

function linePrefix(source: string, start: number): string {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  const prefix = source.slice(lineStart, start);
  return /^[ \t>]*$/.test(prefix) ? prefix : "";
}

function contentPrefix(source: string, start: number): string {
  const lead = source.slice(source.lastIndexOf("\n", start - 1) + 1, start);
  return /^\[\^[^\]\s]+\]:[ \t]+$/.test(lead) ? "    " : linePrefix(source, start);
}

function indent(text: string, prefix: string): string {
  if (!prefix) return text;
  const blank = prefix.replace(/[ \t]+$/, "");
  return text
    .split("\n")
    .map((line, index) => (index === 0 ? line : line ? prefix + line : blank))
    .join("\n");
}

const MARKER = /^([ \t]*)([-*+]|\d+[.)])([ \t]+)/;

function matchSiblingIndent(original: string, patched: string): string {
  const before = new Set(original.split(/\r?\n/));
  const lines = patched.split(/(?<=\n)/);
  let changed = false;
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index]!;
    if (before.has(line.replace(/\r?\n$/, ""))) continue;
    const own = MARKER.exec(line);
    const previous = MARKER.exec(lines[index - 1]!);
    if (!own || !previous) continue;
    const ordered = (marker: string) => /\d/.test(marker);
    if (ordered(own[2]!) !== ordered(previous[2]!)) continue;
    const gap = previous[1]!.length - own[1]!.length;
    if (gap > 0 && gap <= 3 && own[1]!.length > 0) {
      lines[index] = previous[1] + line.slice(own[1]!.length);
      changed = true;
    }
  }
  return changed ? lines.join("") : patched;
}

function escapeLineStarts(original: string, patched: string): string {
  const before = new Set(original.split(/\r?\n/));
  return patched
    .split(/(\r?\n)/)
    .map((line, index) => {
      if (index === 0 || /^\r?\n$/.test(line) || before.has(line)) return line;
      return line.replace(/^([ \t]*)([-+*]|#{1,6}|>|\d+(?=[.)]))(?=[ \t]|$)/, (_match, indent: string, marker: string) => `${indent}\\${marker}`);
    })
    .join("");
}

const DELIMITER_ROW = /^([ \t>]*)(\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?)[ \t]*$/gm;

function matchDelimiters(span: string, source: string): (text: string) => string {
  const found = (text: string) => [...text.matchAll(DELIMITER_ROW)].find((match) => match[2]!.includes("|"))?.[2]!.trim();
  const row = found(span) ?? found(source);
  const width = row ? Math.min(...[...row.matchAll(/:?-+:?/g)].map((cell) => cell[0].length)) : 3;
  const compact = row ? !/\|[ \t]|[ \t]\|/.test(row) : false;
  const outer = row ? row.startsWith("|") : true;
  return (text) =>
    text.replace(DELIMITER_ROW, (line: string, lead: string, cells: string) => {
      if (!cells.includes("|")) return line;
      const parts = [...cells.matchAll(/(:?)-+(:?)/g)].map(([, left, right]) => `${left}${"-".repeat(Math.max(1, width - left!.length - right!.length))}${right}`);
      const body = parts.join(compact ? "|" : " | ");
      return lead + (outer ? (compact ? `|${body}|` : `| ${body} |`) : body);
    });
}

export function fillDefinition(source: string, end: number, nodes: PatchNode[], mdx: boolean): string[] {
  const eol = /\r\n/.test(source) ? "\r\n" : "\n";
  const body = indent(serializeBlocks(nodes, mdx, sourceStyle(source)), "    ").replace(/\r?\n/g, eol);
  return [`${source.slice(0, end)} ${body}${source.slice(end)}`];
}

export function insertBlocks(source: string, offset: number, anchorStart: number, nodes: PatchNode[], mdx: boolean): string[] {
  const prefix = contentPrefix(source, anchorStart);
  const blank = prefix.replace(/[ \t]+$/, "");
  const eol = /\r\n/.test(source) ? "\r\n" : "\n";
  const text = serializeBlocks(nodes, mdx, sourceStyle(source));
  return [...new Set([matchDelimiters("", source)(text), text])].map((shaped) => `${source.slice(0, offset)}${eol}${blank}${eol}${prefix}${indent(shaped, prefix).replace(/\r?\n/g, eol)}${source.slice(offset)}`);
}

export function fillBlocks(source: string, element: number, close: number, nodes: PatchNode[], mdx: boolean): string[] {
  const outer = linePrefix(source, element);
  const prefix = `${outer}  `;
  const eol = /\r\n/.test(source) ? "\r\n" : "\n";
  const text = serializeBlocks(nodes, mdx, sourceStyle(source));
  return [...new Set([matchDelimiters("", source)(text), text])].map(
    (shaped) => `${source.slice(0, close).replace(/[ \t\r\n]*$/, "")}${eol}${prefix}${indent(shaped, prefix).replace(/\r?\n/g, eol)}${eol}${outer}${source.slice(close)}`,
  );
}

export function patchUnit(source: string, start: number, end: number, before: PatchNode[], after: PatchNode[], mdx: boolean): string[] {
  const splice = (from: number, to: number, text: string) => source.slice(0, from) + text + source.slice(to);
  const prefix = linePrefix(source, start);
  if (after.length === 0) {
    const lineStart = source.length && prefix ? source.lastIndexOf("\n", start - 1) + 1 : start;
    const trailing = /^[ \t]*(?:\n[ \t>]*(?=\n))*\n?/.exec(source.slice(end))![0];
    const atEnd = !prefix && !source.slice(end).trim();
    const ending = /\r?\n$/.exec(source)?.[0] ?? "";
    const gap = /(?<=\n)(?:[ \t>]*\r?\n)+$/.exec(source.slice(0, lineStart))?.[0] ?? "";
    const last = Boolean(gap) && !/\n[ \t>]*\r?\n/.test(trailing) && Boolean(source.slice(end + trailing.length).trim());
    return [
      ...(atEnd ? [source.slice(0, lineStart).replace(/\s*$/, "") + ending] : []),
      ...(last ? [source.slice(0, lineStart - gap.length) + source.slice(end + trailing.length)] : []),
      splice(lineStart, end + trailing.length, ""),
      splice(start, end, ""),
    ];
  }
  const span = source.slice(start, end);
  const unitStyle = sourceStyle(span.length > 40 ? span : source);
  const setext = /^(?!#)[^\n]*\r?\n[ \t]*(=+|-{2,})[ \t]*(\r?\n|$)/.test(span) && before.some((node) => node.type === "heading");
  const bulletOrdered: "." | ")" = /^[ \t>]*\d+\)[ \t]/m.test(span) && !/^[ \t>]*\d+\.[ \t]/m.test(span) ? ")" : ".";
  const style = { ...sourceStyle(source), bullet: unitStyle.bullet, bulletOrdered, setext };
  const crlf = /\r\n/.test(source) ? (text: string) => text.replace(/\r?\n/g, "\r\n") : (text: string) => text;
  const delimiters = matchDelimiters(span, source);
  const inner = contentPrefix(source, start);
  const middles = [
    ...new Set(
      [delimiters, (text: string) => text].flatMap((shape) => {
        const oldText = crlf(indent(shape(serializeBlocks(before, mdx, style)), inner));
        const newText = crlf(indent(shape(serializeBlocks(after, mdx, style)), inner));
        const patched = threeWay(span, oldText, newText);
        return patched === undefined ? [newText] : [matchSiblingIndent(span, patched), patched, escapeLineStarts(span, patched), newText];
      }),
    ),
  ];
  const tight = /^[ \t]*\r?\n(?![ \t>]*\r?\n)/.test(source.slice(end));
  const blank = crlf(`\n${prefix.replace(/[ \t]+$/, "")}`);
  const candidates = middles.map((middle) => splice(start, end, middle));
  if (tight) candidates.push(...middles.map((middle) => splice(start, end, middle + blank)));
  return candidates;
}

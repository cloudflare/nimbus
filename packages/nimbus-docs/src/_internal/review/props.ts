import { parse as parseYaml } from "yaml";
import { typography } from "./apply.js";
import { featuresOf, parseLike, type MdastNode } from "./lookup.js";
import { EDITABLE_PROPS } from "./registry.js";
import type { ReviewFile } from "./state.js";

const FRONTMATTER_FIELDS = ["title", "description"] as const;

export interface PropEntry {
  file: number;
  kind: "attribute" | "frontmatter" | "text";
  component: string | null;
  name: string;
  value: string;
  raw: string;
  start: number;
  end: number;
}

type Node = MdastNode & { name?: string | null; attributes?: { type: string; name?: string; value?: unknown }[] };

function attributeRanges(source: string, start: number): Map<string, { start: number; end: number }> {
  const ranges = new Map<string, { start: number; end: number }>();
  let index = start + 1;
  while (index < source.length && /[\w.:-]/.test(source[index]!)) index++;
  while (index < source.length) {
    while (/\s/.test(source[index] ?? "")) index++;
    const char = source[index];
    if (char === undefined || char === ">" || (char === "/" && source[index + 1] === ">")) break;
    if (char === "{") {
      let depth = 0;
      for (; index < source.length; index++) {
        if (source[index] === "{") depth++;
        else if (source[index] === "}" && --depth === 0) break;
      }
      index++;
      continue;
    }
    const nameStart = index;
    while (index < source.length && /[\w.:-]/.test(source[index]!)) index++;
    const name = source.slice(nameStart, index);
    if (!name) return ranges;
    while (/\s/.test(source[index] ?? "")) index++;
    if (source[index] !== "=") continue;
    index++;
    while (/\s/.test(source[index] ?? "")) index++;
    const quote = source[index];
    if (quote === '"' || quote === "'") {
      const close = source.indexOf(quote, index + 1);
      if (close === -1) return ranges;
      ranges.set(name, { start: index + 1, end: close });
      index = close + 1;
    } else if (quote === "{") {
      const literal = /^\{\s*"(?:[^"\\\r\n]|\\.)*"\s*\}/.exec(source.slice(index));
      if (literal) {
        ranges.set(name, { start: index, end: index + literal[0].length });
        index += literal[0].length;
      }
    } else return ranges;
  }
  return ranges;
}

function frontmatterRange(text: string): { start: number; end: number } | undefined {
  const bom = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text.slice(bom));
  if (!match) return undefined;
  const start = bom + match[0].indexOf(match[1]!);
  return { start, end: start + match[1]!.length };
}

function yamlScalar(inner: string, quote: string | undefined): string | undefined {
  if (quote === "'") return inner.replaceAll("''", "'");
  if (quote !== '"') return inner;
  try {
    return JSON.parse(`"${inner}"`) as string;
  } catch {
    return undefined;
  }
}

function frontmatterEntries(file: ReviewFile): PropEntry[] {
  const range = frontmatterRange(file.text);
  if (!range) return [];
  const block = file.text.slice(range.start, range.end);
  let data: Record<string, unknown>;
  try {
    data = (parseYaml(block) ?? {}) as Record<string, unknown>;
  } catch {
    return [];
  }
  const entries: PropEntry[] = [];
  for (const name of FRONTMATTER_FIELDS) {
    const line = new RegExp(`^${name}:[ \\t]*(.*?)[ \\t]*$`, "m").exec(block);
    const value = data[name];
    if (!line || typeof value !== "string" || !line[1]) continue;
    const raw = line[1];
    const rawStart = range.start + line.index + line[0].indexOf(raw, name.length + 1);
    const quote = /^(["']).*\1$/.exec(raw)?.[1];
    const inner = quote ? raw.slice(1, -1) : raw;
    const innerStart = quote ? rawStart + 1 : rawStart;
    if (yamlScalar(inner, quote) !== value) continue;
    entries.push({ file: file.id, kind: "frontmatter", component: null, name, value, raw: inner, start: innerStart, end: innerStart + inner.length });
  }
  return entries;
}

function ownText(node: Node, source: string): { start: number; end: number; value: string } | undefined {
  const [only] = node.children ?? [];
  if (node.type !== "mdxJsxFlowElement" || !/^[a-z][a-z0-9]*$/.test(node.name ?? "") || node.children?.length !== 1 || only?.type !== "text") return undefined;
  const from = only.position?.start.offset;
  const to = only.position?.end.offset;
  if (from === undefined || to === undefined) return undefined;
  const raw = source.slice(from, to);
  const start = from + raw.length - raw.trimStart().length;
  const end = to - (raw.length - raw.trimEnd().length);
  if (start >= end || /[\r\n]/.test(source.slice(start, end))) return undefined;
  return { start, end, value: (only.value ?? "").replace(/\s+/g, " ").trim() };
}

export function propsFor(file: ReviewFile): PropEntry[] {
  const entries = frontmatterEntries(file);
  const tree = parseLike(file, file.text) as Node | undefined;
  if (!tree) return entries;
  const walk = (node: Node) => {
    const own = ownText(node, file.text);
    if (own?.value) entries.push({ file: file.id, kind: "text", component: node.name!, name: "text", value: own.value, raw: file.text.slice(own.start, own.end), start: own.start, end: own.end });
    const editable = node.name ? EDITABLE_PROPS[node.name] : undefined;
    if ((node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") && editable && node.position?.start.offset !== undefined) {
      const ranges = attributeRanges(file.text, node.position.start.offset);
      for (const name of editable) {
        const attribute = node.attributes?.find((candidate) => candidate.type === "mdxJsxAttribute" && candidate.name === name);
        const range = ranges.get(name);
        const value = attribute && range ? attributeValue(attribute.value) : undefined;
        if (value === undefined) continue;
        const raw = file.text.slice(range!.start, range!.end);
        if (typeof attribute!.value === "string" && raw !== value) continue;
        entries.push({ file: file.id, kind: "attribute", component: node.name!, name, value, raw, start: range!.start, end: range!.end });
      }
    }
    (node.children as Node[] | undefined)?.forEach(walk);
  };
  walk(tree);
  return entries;
}

export type PropWrite =
  | { status: "saved"; text: string; start: number; end: number; delta: number; raw: string; from: number; to: number }
  | { status: "stale" | "refused" };

const PLAIN_YAML = /^(?![-?:,\[\]{}#&*!|>'"%@`\s])(?!.*(:\s|\s#))(?!.*:$)[^\r\n]*$/;

export function writeProp(file: ReviewFile, entry: { kind: PropEntry["kind"]; name: string; start: number; end: number; expected: string; value: string }): PropWrite {
  const { start, end, expected } = entry;
  const value = (entry.kind === "text" ? entry.value.replace(/\s+/g, " ") : entry.value.replace(/[\r\n]+/g, " ")).trim();
  if (file.text.slice(start, end) !== expected) return { status: "stale" };
  if (!value) return { status: "refused" };
  if (entry.kind === "frontmatter") return writeFrontmatter(file, entry.name, start, end, value);
  if (entry.kind === "text") return writeText(file, start, end, value);
  return writeAttribute(file, entry.name, start, end, value);
}

function writeText(file: ReviewFile, start: number, end: number, value: string): PropWrite {
  const holderAt = (text: string, at?: number): Node | undefined => {
    let match: Node | undefined;
    const walk = (node: Node) => {
      const own = match ? undefined : ownText(node, text);
      if (own?.start === start && (at === undefined ? own.end === end : node.position?.start.offset === at)) match = node;
      else if (!match) (node.children as Node[] | undefined)?.forEach(walk);
    };
    const tree = parseLike(file, text) as Node | undefined;
    if (tree) walk(tree);
    return match;
  };
  let holder: Node | undefined;
  try {
    holder = holderAt(file.text);
  } catch {
    return { status: "refused" };
  }
  if (!holder) return { status: "stale" };
  const plain = featuresOf(file)?.smartPunctuation !== false ? typography : (text: string) => text;
  const wanted = plain(value);
  for (const replacement of [wanted, wanted.replace(/[\\`*_{}[\]<>&#~|]/g, "\\$&")]) {
    const candidate = saved(file, start, end, replacement, false);
    try {
      const after = holderAt(candidate.text, holder.position?.start.offset);
      if (after && after.name === holder.name && plain(ownText(after, candidate.text)?.value ?? "") === wanted) return candidate;
    } catch {}
  }
  return { status: "refused" };
}

function saved(file: ReviewFile, from: number, to: number, replacement: string, wrapped: boolean): PropWrite & { status: "saved" } {
  const text = file.text.slice(0, from) + replacement + file.text.slice(to);
  const raw = wrapped ? replacement.slice(1, -1) : replacement;
  const valueStart = wrapped ? from + 1 : from;
  return { status: "saved", text, start: valueStart, end: valueStart + raw.length, delta: replacement.length - (to - from), raw, from, to };
}

function writeFrontmatter(file: ReviewFile, name: string, start: number, end: number, value: string): PropWrite {
  const quote = file.text[start - 1];
  const quoted = quote === '"' || quote === "'";
  const plain = /^\p{L}/u.test(value) && PLAIN_YAML.test(value) && !/^(y|yes|n|no|on|off|true|false|null)$/i.test(value);
  const candidates = [
    ...(!quoted && plain ? [saved(file, start, end, value, false)] : []),
    quoted ? saved(file, start - 1, end + 1, JSON.stringify(value), true) : saved(file, start, end, JSON.stringify(value), true),
  ];
  for (const candidate of candidates) {
    const range = frontmatterRange(candidate.text);
    try {
      const data = range ? (parseYaml(candidate.text.slice(range.start, range.end)) as Record<string, unknown>) : undefined;
      if (data?.[name] === value) return candidate;
    } catch {}
  }
  return { status: "refused" };
}

function elementWith(tree: Node | undefined, text: string, name: string, start: number, end: number): Node | undefined {
  let match: Node | undefined;
  const walk = (node: Node) => {
    if (match) return;
    const offset = node.position?.start.offset;
    if (offset !== undefined && offset < start && (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement")) {
      const range = attributeRanges(text, offset).get(name);
      if (range?.start === start && range.end === end) {
        match = node;
        return;
      }
    }
    (node.children as Node[] | undefined)?.forEach(walk);
  };
  if (tree) walk(tree);
  return match;
}

function writeAttribute(file: ReviewFile, name: string, start: number, end: number, value: string): PropWrite {
  let element: Node | undefined;
  try {
    element = elementWith(parseLike(file, file.text) as Node | undefined, file.text, name, start, end);
  } catch {
    return { status: "refused" };
  }
  if (!element) return { status: "stale" };
  const expression = file.text[start] === "{";
  const quote = expression ? undefined : file.text[start - 1];
  const from = expression ? start : start - 1;
  const to = expression ? end : end + 1;
  const candidate =
    quote && !value.includes(quote)
      ? saved(file, start, end, value, false)
      : !value.includes('"')
        ? saved(file, from, to, `"${value}"`, true)
        : !value.includes("'")
          ? saved(file, from, to, `'${value}'`, true)
          : saved(file, from, to, `{${JSON.stringify(value)}}`, false);
  let after: Node | undefined;
  try {
    after = elementWith(parseLike(file, candidate.text) as Node | undefined, candidate.text, name, candidate.start, candidate.end);
  } catch {
    return { status: "refused" };
  }
  const attribute = after?.attributes?.find((item) => item.type === "mdxJsxAttribute" && item.name === name);
  if (!after || after.position?.start.offset !== element.position?.start.offset || attributeValue(attribute?.value) !== value) return { status: "refused" };
  return candidate;
}

function attributeValue(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  const source = (value as { type?: string; value?: string } | undefined)?.type === "mdxJsxAttributeValueExpression" ? (value as { value: string }).value.trim() : undefined;
  if (!source || !/^"(?:[^"\\\r\n]|\\.)*"$/.test(source)) return undefined;
  try {
    return JSON.parse(source) as string;
  } catch {
    return undefined;
  }
}

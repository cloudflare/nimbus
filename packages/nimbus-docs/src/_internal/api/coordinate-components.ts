import type {
  ApiCodeSampleView,
  ApiExampleView,
  ApiFieldView,
  ApiOperationPage,
  ApiUnionView,
  JsonValue,
} from "./api-view-types.js";
import { parseCitation, CITATION_SENTINEL } from "./citations.js";
import { inlineCode, inlineText, link, plainText, safeHref } from "./markdown-inline.js";
import { suggest } from "../levenshtein.js";
import { withBase } from "../url.js";

export const COORDINATE_COMPONENTS = ["ApiExample", "ApiFields", "ApiOperations"] as const;

export type CoordinateComponent = (typeof COORDINATE_COMPONENTS)[number];

export const isCoordinateComponent = (name: string | null): name is CoordinateComponent =>
  (COORDINATE_COMPONENTS as readonly (string | null)[]).includes(name);

export interface CoordinateSource {
  coordinates: ReadonlySet<string>;
  operation(coordinate: string): Promise<ApiOperationPage | undefined>;
}

export type CoordinateSources = (collection: string, version: string | undefined) => Promise<CoordinateSource | undefined>;

export interface CoordinateTarget {
  operation: ApiOperationPage;
  coordinate: string;
}

export async function resolveComponentCoordinate(value: string, sources: CoordinateSources): Promise<CoordinateTarget> {
  const parsed = parseCitation(`${CITATION_SENTINEL}${value.trim()}`);
  if (!parsed || "fault" in parsed) {
    throw new Error(`nimbus-docs: "${value}" is not a coordinate${parsed ? `: ${parsed.fault.replace(CITATION_SENTINEL, "")}` : "."}`);
  }
  const { collection, version, coordinate } = parsed;
  const source = await sources(collection, version);
  if (!source) {
    throw new Error(`nimbus-docs: "${value}" names no API: there is no collection "${collection}"${version ? ` with version "${version}"` : ""}.`);
  }
  const found: CoordinateTarget[] = [];
  let failure: unknown;
  for (let end = coordinate.length; end > 0; end = coordinate.lastIndexOf(".", end - 1)) {
    const page = coordinate.slice(0, end);
    if (!source.coordinates.has(page)) continue;
    const operation = await source.operation(page);
    if (!operation) {
      failure ??= new Error(`nimbus-docs: "${value}" names ${page}, which is not an operation.`);
      continue;
    }
    const target = { operation, coordinate };
    try {
      if (coordinate !== page) fieldList(target);
      found.push(target);
    } catch (error) {
      failure ??= error;
    }
  }
  if (found.length > 1) {
    const operations = found.map(({ operation }) => `"${operation.coordinate}"`).join(" and ");
    throw new Error(`nimbus-docs: "${value}" is ambiguous: it names something on both ${operations}.`);
  }
  if (found[0]) return found[0];
  if (failure) throw failure;
  const near = suggest(coordinate, source.coordinates);
  throw new Error(`nimbus-docs: "${value}" names no operation.${near ? ` Did you mean "${collection}${version ? `@${version}` : ""}:${near}"?` : ""}`);
}

export function operationOf({ operation, coordinate }: CoordinateTarget): ApiOperationPage {
  if (coordinate !== operation.coordinate) {
    throw new Error(`nimbus-docs: "${coordinate}" names fields of ${operation.title}; name the operation itself, "${operation.coordinate}".`);
  }
  return operation;
}

export async function loadComponentTargets(values: readonly string[], sources: CoordinateSources): Promise<Map<string, CoordinateTarget>> {
  const targets = await Promise.all(values.map((value) => resolveComponentCoordinate(value, sources)));
  return new Map(values.map((value, i) => [value, targets[i]!]));
}

interface FieldList {
  coordinate: string;
  fields: ApiFieldView[];
  union?: ApiUnionView;
  total?: number;
}

function* fieldLists(operation: ApiOperationPage): Generator<FieldList> {
  for (const group of operation.parameters) {
    yield { coordinate: `${operation.coordinate}.${group.location}`, fields: group.fields, total: group.truncated?.total };
  }
  yield { coordinate: operation.coordinate, fields: operation.body, union: operation.bodyUnion, total: operation.bodyTruncated?.total };
  for (const response of operation.responses) {
    yield { coordinate: response.coordinate, fields: response.fields, union: response.bodyUnion, total: response.truncated?.total };
    if (response.headers) yield { coordinate: `${response.coordinate}.header`, fields: response.headers };
  }
}

export interface FieldRow {
  field: ApiFieldView;
  path: string;
  depth: number;
  owner?: string;
  options: FieldOption[];
  omitted?: number;
  branchOmitted?: { count: number; label: string; href?: string }[];
}

export interface FieldOption {
  label: string;
  when?: { property: string; value: string };
}

interface RowContext {
  prefix: string;
  depth: number;
  owner?: string;
  options: FieldOption[];
}

function rowsOf(fields: ApiFieldView[], union: ApiUnionView | undefined, at: RowContext): FieldRow[] {
  const rows: FieldRow[] = [];
  for (const field of fields) {
    const path = at.prefix + field.name;
    const row: FieldRow = { field, path, depth: at.depth, owner: at.owner, options: at.options };
    if (field.truncated) row.omitted = field.childCount - field.children.length;
    rows.push(row, ...rowsOf(field.children, field.union, { ...at, prefix: `${path}.`, depth: at.depth + 1 }));
  }
  const entries = union ? [...(union.mapping ?? []), ...union.variants.map((variant) => ({ variant, value: undefined }))] : [];
  for (const { variant, value } of entries) {
    const label = variant.title ?? variant.label;
    const when = value !== undefined && union?.discriminator ? { property: union.discriminator, value } : undefined;
    const branch = rowsOf(variant.fields ?? [], variant.union, {
      ...at,
      owner: variant.href ?? at.owner,
      options: [...at.options, when ? { label, when } : { label }],
    });
    const last = branch[branch.length - 1];
    if (last && variant.fieldsTruncated) {
      (last.branchOmitted ??= []).push({ count: variant.fieldsTruncated.total - (variant.fields?.length ?? 0), label, href: variant.href });
    }
    rows.push(...branch);
  }
  return rows;
}

const ROOT: RowContext = { prefix: "", depth: 0, options: [] };

const hasFields = (list: FieldList) => list.fields.length > 0 || list.union !== undefined;

function nestedList(lists: FieldList[], coordinate: string): FieldList | undefined {
  for (const { fields, union } of lists) {
    for (const { field } of rowsOf(fields, union, ROOT)) {
      if (field.coordinate !== coordinate) continue;
      const nested = { coordinate, fields: field.children, union: field.union, total: field.truncated ? field.childCount : undefined };
      if (hasFields(nested)) return nested;
    }
  }
  return undefined;
}

export function fieldList({ operation, coordinate }: CoordinateTarget): FieldList {
  const lists = [...fieldLists(operation)].filter(hasFields);
  const list = lists.find((candidate) => candidate.coordinate === coordinate);
  const nested = nestedList(lists, coordinate);
  if (list && nested) {
    const dot = coordinate.lastIndexOf(".");
    throw new Error(
      `nimbus-docs: "${coordinate}" is ambiguous on ${operation.title}: it names a list and a field. For the field, use the coordinate "${coordinate.slice(0, dot)}" with fields={["${coordinate.slice(dot + 1)}"]}.`,
    );
  }
  const found = list ?? nested;
  if (found) return found;
  throw new Error(`nimbus-docs: ${operation.title} has no fields at "${coordinate}". It has: ${lists.map((l) => l.coordinate).join(", ")}.`);
}

const LISTED = 12;

function nearest(name: string, known: Iterable<string>): string {
  const near = suggest(name, known);
  if (near) return ` Did you mean "${near}"?`;
  const all = [...new Set(known)];
  if (all.length === 0) return "";
  return ` It has: ${all.slice(0, LISTED).join(", ")}${all.length > LISTED ? ", and more" : ""}.`;
}

export function fieldRows(list: FieldList, names?: readonly string[]): FieldRow[] {
  const rows = rowsOf(list.fields, list.union, ROOT);
  if (!names) return rows;
  const groups = new Map<FieldOption[], number[]>();
  rows.forEach((row, i) => {
    const indexes = groups.get(row.options);
    if (indexes) indexes.push(i);
    else groups.set(row.options, [i]);
  });
  const picked = new Map<number, number>();
  names.forEach((name, order) => {
    const starts = [...groups.values()].flatMap((indexes) => {
      const byCoordinate = indexes.filter((i) => rows[i]!.field.coordinate === `${list.coordinate}.${name}`);
      return byCoordinate.length > 0 ? byCoordinate : indexes.filter((i) => rows[i]!.path === name);
    });
    if (starts.length === 0) {
      const partial = list.total !== undefined || rows.some((row) => row.omitted || row.branchOmitted);
      const missing = partial ? `lists only some of its fields, and "${name}" is not among them.` : `has no field "${name}".`;
      throw new Error(`nimbus-docs: ${list.coordinate} ${missing}${nearest(name, rows.map(({ path }) => path))}`);
    }
    for (const start of starts) {
      const { depth } = rows[start]!;
      for (let i = start; i === start || (i < rows.length && rows[i]!.depth > depth); i++) {
        if (!picked.has(i)) picked.set(i, order);
      }
    }
  });
  const group = new Map([...groups.keys()].map((options, i) => [options, i]));
  return [...picked]
    .sort(([a, x], [b, y]) => group.get(rows[a]!.options)! - group.get(rows[b]!.options)! || x - y || a - b)
    .map(([i]) => rows[i]!);
}

export const operationHref = (operation: ApiOperationPage, base: string) => withBase(operation.href, base);

export function fieldHref(operation: ApiOperationPage, { field, owner }: FieldRow, base: string): string {
  if (field.anchor) return withBase(`${operation.href}#${field.anchor}`, base);
  return withBase(owner ?? field.link?.href ?? field.typeRef?.href ?? operation.href, base);
}

export function optionGroups(rows: readonly FieldRow[]): { options: FieldOption[]; rows: FieldRow[] }[] {
  const groups: { options: FieldOption[]; rows: FieldRow[] }[] = [];
  for (const row of rows) {
    const group = groups[groups.length - 1];
    if (group?.options === row.options) group.rows.push(row);
    else groups.push({ options: row.options, rows: [row] });
  }
  return groups;
}

export function fieldType(field: ApiFieldView): string {
  return field.nullable && !/\bnull\b/.test(field.type) ? `${field.type} or null` : field.type;
}

export function enumValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

const moreFields = (count: number) => `${count} more field${count === 1 ? "" : "s"}`;

export function omittedNotes(operation: ApiOperationPage, row: FieldRow, base: string): { text: string; href: string }[] {
  const notes = [];
  if (row.omitted) notes.push({ text: moreFields(row.omitted), href: fieldHref(operation, row, base) });
  for (const branch of row.branchOmitted ?? []) {
    notes.push({
      text: `${moreFields(branch.count)} of ${branch.label}`,
      href: branch.href ? withBase(branch.href, base) : fieldHref(operation, row, base),
    });
  }
  return notes;
}

export function pickJson(value: JsonValue, paths: readonly string[]): JsonValue | undefined {
  if (Array.isArray(value)) {
    const items = value.map((item) => pickJson(item, paths));
    return items.some((item) => item !== undefined) ? items.map((item) => item ?? {}) : undefined;
  }
  if (value === null || typeof value !== "object") return undefined;
  const kept: Record<string, JsonValue> = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    const inner = paths.filter((path) => path.startsWith(`${key}.`)).map((path) => path.slice(key.length + 1));
    const picked = paths.includes(key) ? (child as JsonValue) : pickJson(child as JsonValue, inner);
    if (picked !== undefined) kept[key] = picked;
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

function* jsonPaths(value: JsonValue, prefix = ""): Generator<string> {
  if (Array.isArray(value)) {
    for (const item of value) yield* jsonPaths(item, prefix);
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      yield prefix + key;
      yield* jsonPaths(child as JsonValue, `${prefix}${key}.`);
    }
  }
}

export interface ExampleResponse {
  status: string;
  lang: "json" | "text";
  source: string;
  highlightedHtml?: string;
}

const isJson = (example: ApiExampleView) => example.mediaType.includes("json");

function exampleSource(example: ApiExampleView, value = example.value): string {
  return typeof value === "string" && !isJson(example) ? value : JSON.stringify(value, null, 2);
}

export function exampleResponse(operation: ApiOperationPage, pick: readonly string[] | false | undefined): ExampleResponse | undefined {
  if (pick === false) return undefined;
  const withExample = operation.responses.filter((response) => response.example);
  const response = withExample.find((candidate) => candidate.statusClass === "success") ?? withExample[0];
  if (!response?.example) {
    if (pick) throw new Error(`nimbus-docs: ${operation.title} has no response example to pick fields from.`);
    return undefined;
  }
  const { example } = response;
  const lang = isJson(example) ? "json" : "text";
  if (!pick) return { status: response.status, lang, source: exampleSource(example), highlightedHtml: example.highlightedHtml };
  if (!isJson(example)) throw new Error(`nimbus-docs: ${operation.title}'s ${response.status} example is ${example.mediaType}, so it has no fields to pick.`);
  const known = new Set(jsonPaths(example.value));
  for (const path of pick) {
    if (!known.has(path)) throw new Error(`nimbus-docs: ${operation.title}'s ${response.status} example has no "${path}".${nearest(path, known)}`);
  }
  return { status: response.status, lang, source: exampleSource(example, pickJson(example.value, pick) ?? {}) };
}

export function exampleSamples(operation: ApiOperationPage, names: readonly string[] | undefined, example?: string): ApiCodeSampleView[] {
  let samples = operation.samples;
  if (example !== undefined) {
    const examples = operation.requestExamples ?? [];
    const selected = examples.find((entry) => entry.id === example);
    if (!selected) {
      throw new Error(`nimbus-docs: ${operation.title} has no request example "${example}".${nearest(example, examples.map((entry) => entry.id))}`);
    }
    if (!selected.samples) {
      throw new Error(
        `nimbus-docs: the API reference for ${operation.title} was published without code samples for request example "${example}". Either the operation's page data is too large to include them, or the site that publishes it needs a newer Nimbus release.`,
      );
    }
    if (!selected.samples.length) {
      throw new Error(`nimbus-docs: ${operation.title} has no code samples for request example "${example}".`);
    }
    samples = selected.samples;
  }
  if (!names) return samples;
  return names.map((name) => {
    const key = name.toLowerCase();
    const sample =
      samples.find((candidate) => candidate.id === name) ??
      samples.find((candidate) => candidate.id.toLowerCase() === key) ??
      samples.find((candidate) => candidate.lang.toLowerCase() === key || candidate.label.toLowerCase() === key);
    if (!sample) {
      throw new Error(`nimbus-docs: ${operation.title} has no "${name}" sample. It has: ${samples.map((s) => s.id).join(", ")}.`);
    }
    return sample;
  });
}

export const sampleLang = (lang: string) => (lang === "curl" ? "bash" : lang);

const longestRun = (text: string) => (text.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);

function fence(lang: string, body: string): string {
  const marks = "`".repeat(Math.max(3, longestRun(body) + 1));
  return `${marks}${lang.replace(/[\s`]+/g, "")}\n${body}\n${marks}`;
}

const cell = (text: string) => text.replace(/\\+\|?|\|/g, (run) => (run.endsWith("|") && run.length % 2 === 1 ? `${run.slice(0, -1)}\\|` : run));
const cellJson = (json: string) => inlineCode(/\\\|/.test(json) ? json.replace(/\|/g, "\\u007c") : json);
const cellCode = (value: string) =>
  value === "" || value.startsWith('"') || /\\\|/.test(value) ? cellJson(JSON.stringify(value)) : inlineCode(value);
const lineStart = (text: string) => text.replace(/^(?:[-+]|\d+[.)])(?=\s|$)/, (marker) => `${marker.slice(0, -1)}\\${marker.slice(-1)}`);
const request = (operation: ApiOperationPage) => inlineCode(`${operation.method.toUpperCase()} ${operation.path}`);
const operationLink = (operation: ApiOperationPage, base: string) =>
  `${link(operation.title, operationHref(operation, base))} ${request(operation)}${operation.deprecated ? " (deprecated)" : ""}`;

export function apiExampleMarkdown(
  target: CoordinateTarget,
  { example, samples, response: pick }: { example?: string; samples?: readonly string[]; response?: readonly string[] | false },
  base: string,
): string {
  const operation = operationOf(target);
  const out = [operationLink(operation, base)];
  for (const sample of exampleSamples(operation, samples, example)) out.push(`${lineStart(plainText(sample.label))}:`, fence(sampleLang(sample.lang), sample.source));
  const response = exampleResponse(operation, pick);
  if (response) out.push(`Response ${inlineCode(response.status)}:`, fence(response.lang, response.source));
  return out.join("\n\n");
}

export function apiFieldsMarkdown(target: CoordinateTarget, names: readonly string[] | undefined, base: string): string {
  const list = fieldList(target);
  const tables = optionGroups(fieldRows(list, names)).map(({ options, rows }) => {
    const table = ["| Field | Type | Description |", "| --- | --- | --- |", ...rows.map((row) => fieldRowMarkdown(target, row, base))].join("\n");
    if (options.length === 0) return table;
    const names = options.map(({ label, when }) =>
      when ? `when ${inlineCode(when.property)} is ${inlineCode(when.value)} (${plainText(label)})` : `as ${plainText(label)}`,
    );
    const heading = names.join(", ");
    return `${heading[0]!.toUpperCase()}${heading.slice(1)}:\n\n${table}`;
  });
  const all = tables.join("\n\n");
  return list.total === undefined ? all : `${all}\n\n${link(`All ${list.total} fields`, operationHref(target.operation, base))}`;
}

function fieldRowMarkdown(target: CoordinateTarget, row: FieldRow, base: string): string {
  const { field, path } = row;
  const href = fieldHref(target.operation, row, base);
  const notes = [inlineText(field.description ?? "")];
  const value = (item: unknown) => (typeof item === "string" ? cellCode(item) : cellJson(JSON.stringify(item)));
  if (field.enum) notes.push(`One of ${field.enum.map(value).join(", ")}.`);
  if (field.default !== undefined) notes.push(`Default ${cellJson(JSON.stringify(field.default))}.`);
  for (const more of omittedNotes(target.operation, row, base)) notes.push(`${link(more.text, more.href)}.`);
  const type = [cellCode(fieldType(field)), field.required && "required", field.deprecated && "deprecated"].filter(Boolean).join(", ");
  return `| ${cell(`[${cellCode(path)}](${safeHref(href)})`)} | ${cell(type)} | ${cell(notes.filter(Boolean).join(" "))} |`;
}

export function apiOperationsMarkdown(targets: readonly CoordinateTarget[], base: string): string {
  return targets.map((target) => `- ${operationLink(operationOf(target), base)}`).join("\n");
}

const STRING = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`;
const STRING_LITERAL = new RegExp(`^(?:${STRING})$`);
const STRING_LIST = new RegExp(String.raw`^\[\s*(?:(?:${STRING})\s*(?:,\s*(?:${STRING})\s*)*,?\s*)?\]$`);
const ESCAPE = /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|u\{([0-9a-fA-F]{1,6})\}|(.))/g;
const ESCAPED: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", 0: "\0" };

function decodeString(literal: string): string {
  return literal.slice(1, -1).replace(ESCAPE, (_escape, hex?: string, unit?: string, point?: string, char = "") => {
    const code = hex ?? unit ?? point;
    return code ? String.fromCodePoint(Number.parseInt(code, 16)) : (ESCAPED[char] ?? char);
  });
}

export function stringLiteral(source: string): string | undefined {
  const trimmed = source.trim();
  return STRING_LITERAL.test(trimmed) ? decodeString(trimmed) : undefined;
}

export function stringList(source: string): string[] | undefined {
  const trimmed = source.trim();
  if (!STRING_LIST.test(trimmed)) return undefined;
  return [...trimmed.matchAll(new RegExp(STRING, "g"))].map(([literal]) => decodeString(literal));
}

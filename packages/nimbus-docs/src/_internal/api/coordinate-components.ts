/**
 * Components that show part of the API reference inside a page, each named by
 * a coordinate: an operation (`api:getDailyForecast`, `api@v1:getForecast`),
 * or a field list on its page (`api:getDailyForecast.query`,
 * `api:getDailyForecast.response.200.days`). The page renders them from the
 * operation; the page's Markdown spells them out in full from the same
 * operation, so an agent reads what a person sees, with nothing scrolled away.
 */

import type {
  ApiCodeSampleView,
  ApiExampleView,
  ApiFieldView,
  ApiOperationPage,
  ApiUnionView,
  JsonValue,
} from "./api-view-types.js";
import { parseCitation, CITATION_SENTINEL } from "./citations.js";
import { suggest } from "../levenshtein.js";
import { withBase } from "../url.js";

export const COORDINATE_COMPONENTS = ["ApiExample", "ApiFields", "ApiOperations"] as const;

export type CoordinateComponent = (typeof COORDINATE_COMPONENTS)[number];

export const isCoordinateComponent = (name: string | null): name is CoordinateComponent =>
  (COORDINATE_COMPONENTS as readonly (string | null)[]).includes(name);

// ── Resolving ───────────────────────────────────────────────────────────────

/** One API version's pages, as coordinate components resolve against them. */
export interface CoordinateSource {
  coordinates: ReadonlySet<string>;
  operation(coordinate: string): Promise<ApiOperationPage | undefined>;
}

export type CoordinateSources = (collection: string, version: string | undefined) => Promise<CoordinateSource | undefined>;

/** What a component coordinate names: an operation, and a coordinate on its page. */
export interface CoordinateTarget {
  operation: ApiOperationPage;
  /** The operation's own coordinate, or one of a field list on its page. */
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
  // A page coordinate is opaque and may hold dots, so the page is the longest
  // prefix that is one; what follows is a coordinate on that page.
  for (let end = coordinate.length; end > 0; end = coordinate.lastIndexOf(".", end - 1)) {
    const page = coordinate.slice(0, end);
    if (!source.coordinates.has(page)) continue;
    const operation = await source.operation(page);
    if (!operation) throw new Error(`nimbus-docs: "${value}" names ${page}, which is not an operation.`);
    const target = { operation, coordinate };
    if (coordinate !== page) fieldList(target);
    return target;
  }
  const near = suggest(coordinate, source.coordinates);
  throw new Error(`nimbus-docs: "${value}" names no operation.${near ? ` Did you mean "${collection}${version ? `@${version}` : ""}:${near}"?` : ""}`);
}

/** The operation a target names, for a component that shows an operation, not a field list. */
export function operationOf({ operation, coordinate }: CoordinateTarget): ApiOperationPage {
  if (coordinate !== operation.coordinate) {
    throw new Error(`nimbus-docs: "${coordinate}" names fields of ${operation.title}; name the operation itself, "${operation.coordinate}".`);
  }
  return operation;
}

/** What each coordinate names, by coordinate as written. */
export async function loadComponentTargets(values: readonly string[], sources: CoordinateSources): Promise<Map<string, CoordinateTarget>> {
  const targets = await Promise.all(values.map((value) => resolveComponentCoordinate(value, sources)));
  return new Map(values.map((value, i) => [value, targets[i]!]));
}

// ── Fields ──────────────────────────────────────────────────────────────────

/** A field list on an operation's page: a parameter group, the request body,
 *  a response, or an object field's children. */
interface FieldList {
  coordinate: string;
  fields: ApiFieldView[];
  union?: ApiUnionView;
  /** How many fields the reference has, where it lists fewer. */
  total?: number;
}

function* fieldLists(operation: ApiOperationPage): Generator<FieldList> {
  for (const group of operation.parameters) {
    yield { coordinate: `${operation.coordinate}.${group.location}`, fields: group.fields, total: group.truncated?.total };
  }
  yield { coordinate: operation.coordinate, fields: operation.body, union: operation.bodyUnion, total: operation.bodyTruncated?.total };
  for (const response of operation.responses) {
    yield { coordinate: response.coordinate, fields: response.fields, union: response.bodyUnion, total: response.truncated?.total };
  }
}

/** A table row: a field, its name relative to the list, and the schema page
 *  that describes it when it's a union branch's. */
export interface FieldRow {
  field: ApiFieldView;
  path: string;
  /** How deep the field is below the list: its rows follow it, deeper. */
  depth: number;
  owner?: string;
  /** The union options the field belongs to, outermost first: it is there
   *  only when the value takes each of them. */
  options: FieldOption[];
  /** How many of the field's own fields the reference leaves out. */
  omitted?: number;
  /** On a union branch's last row: the fields left out of each branch that
   *  ends there, innermost first. */
  branchOmitted?: { count: number; label: string; href?: string }[];
}

/** A union option: its name, and the discriminator value that selects it. */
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

/** Every field under a list, depth first. */
function rowsOf(fields: ApiFieldView[], union: ApiUnionView | undefined, at: RowContext): FieldRow[] {
  const rows: FieldRow[] = [];
  for (const field of fields) {
    const path = at.prefix + field.name;
    const row: FieldRow = { field, path, depth: at.depth, owner: at.owner, options: at.options };
    if (field.truncated) row.omitted = field.childCount - field.children.length;
    rows.push(row, ...rowsOf(field.children, field.union, { ...at, prefix: `${path}.`, depth: at.depth + 1 }));
  }
  // A union's options follow its own fields: mapped options first, as the explorer lists them.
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

/** The field list a target names. */
export function fieldList({ operation, coordinate }: CoordinateTarget): FieldList {
  const lists = [...fieldLists(operation)];
  const list = lists.find((candidate) => candidate.coordinate === coordinate);
  if (list) return list;
  for (const { fields, union } of lists) {
    for (const { field } of rowsOf(fields, union, ROOT)) {
      if (field.coordinate !== coordinate) continue;
      return { coordinate, fields: field.children, union: field.union, total: field.truncated ? field.childCount : undefined };
    }
  }
  throw new Error(`nimbus-docs: ${operation.title} has no fields at "${coordinate}". It has: ${lists.map((l) => l.coordinate).join(", ")}.`);
}

/** A list's fields and everything beneath them, in reading order; with
 *  `names`, only those fields and what is beneath them. A name is a field's
 *  coordinate below the list, else its dotted path. */
export function fieldRows(list: FieldList, names?: readonly string[]): FieldRow[] {
  const rows = rowsOf(list.fields, list.union, ROOT);
  if (!names) return rows;
  const groups = new Map<FieldOption[], number[]>();
  rows.forEach((row, i) => {
    const indexes = groups.get(row.options);
    if (indexes) indexes.push(i);
    else groups.set(row.options, [i]);
  });
  // A name picks its field in every union option that has it, with the rows beneath.
  const picked = new Map<number, number>();
  names.forEach((name, order) => {
    const starts = [...groups.values()].flatMap((indexes) => {
      const byCoordinate = indexes.filter((i) => rows[i]!.field.coordinate === `${list.coordinate}.${name}`);
      return byCoordinate.length > 0 ? byCoordinate : indexes.filter((i) => rows[i]!.path === name);
    });
    if (starts.length === 0) {
      const near = suggest(name, rows.map(({ path }) => path));
      throw new Error(`nimbus-docs: ${list.coordinate} has no field "${name}".${near ? ` Did you mean "${near}"?` : ""}`);
    }
    for (const start of starts) {
      const { depth } = rows[start]!;
      for (let i = start; i === start || (i < rows.length && rows[i]!.depth > depth); i++) {
        if (!picked.has(i)) picked.set(i, order);
      }
    }
  });
  // Each option's rows stay together, in the order named.
  const group = new Map([...groups.keys()].map((options, i) => [options, i]));
  return [...picked]
    .sort(([a, x], [b, y]) => group.get(rows[a]!.options)! - group.get(rows[b]!.options)! || x - y || a - b)
    .map(([i]) => rows[i]!);
}

/** Where an operation is described. */
export const operationHref = (operation: ApiOperationPage, base: string) => withBase(operation.href, base);

/** Where a row's field is described: its anchor on the operation's page, else
 *  the schema page that owns it, else the operation's page. */
export function fieldHref(operation: ApiOperationPage, { field, owner }: FieldRow, base: string): string {
  if (field.anchor) return withBase(`${operation.href}#${field.anchor}`, base);
  return withBase(owner ?? field.link?.href ?? field.typeRef?.href ?? operation.href, base);
}

/** Rows in runs that share their union options: the list's own fields, then
 *  each option's, so a table can name an option once. */
export function optionGroups(rows: readonly FieldRow[]): { options: FieldOption[]; rows: FieldRow[] }[] {
  const groups: { options: FieldOption[]; rows: FieldRow[] }[] = [];
  for (const row of rows) {
    const group = groups[groups.length - 1];
    if (group?.options === row.options) group.rows.push(row);
    else groups.push({ options: row.options, rows: [row] });
  }
  return groups;
}

/** A field's type as the reference reads it: `string or null`. */
export function fieldType(field: ApiFieldView): string {
  return field.nullable && !/\bnull\b/.test(field.type) ? `${field.type} or null` : field.type;
}

/** An enum value: a string bare, as the reference shows it; anything else as JSON. */
export function enumValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

const moreFields = (count: number) => `${count} more field${count === 1 ? "" : "s"}`;

/** A row's notes of the fields the reference leaves out after it, and where they are. */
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

// ── Examples ────────────────────────────────────────────────────────────────

/** Only the named paths of a JSON value; in an array, of each item. */
export function pickJson(value: JsonValue, paths: readonly string[]): JsonValue {
  if (Array.isArray(value)) return value.map((item) => pickJson(item, paths));
  if (value === null || typeof value !== "object") return value;
  const kept: Record<string, JsonValue> = {};
  for (const [key, child] of Object.entries(value)) {
    if (paths.includes(key)) kept[key] = child as JsonValue;
    else {
      const inner = paths.filter((path) => path.startsWith(`${key}.`)).map((path) => path.slice(key.length + 1));
      if (inner.length > 0) kept[key] = pickJson(child as JsonValue, inner);
    }
  }
  return kept;
}

/** A response example as a component shows it. `highlightedHtml` is the
 *  reference's own, present when the example is shown whole. */
export interface ExampleResponse {
  status: string;
  lang: "json" | "text";
  source: string;
  highlightedHtml?: string;
}

const isJson = (example: ApiExampleView) => /[/+]json\b/.test(example.mediaType);

function exampleSource(example: ApiExampleView, value = example.value): string {
  return typeof value === "string" && !isJson(example) ? value : JSON.stringify(value, null, 2);
}

/** The response an example shows: the first success with an example, whole or
 *  only the named paths of it, or none (`false`). */
export function exampleResponse(operation: ApiOperationPage, pick: readonly string[] | false | undefined): ExampleResponse | undefined {
  if (pick === false) return undefined;
  const withExample = operation.responses.filter((response) => response.example);
  const response = withExample.find((candidate) => candidate.statusClass === "success") ?? withExample[0];
  if (!response?.example) return undefined;
  const { example } = response;
  const lang = isJson(example) ? "json" : "text";
  if (!pick) return { status: response.status, lang, source: exampleSource(example), highlightedHtml: example.highlightedHtml };
  if (!isJson(example)) throw new Error(`nimbus-docs: ${operation.title}'s ${response.status} example is ${example.mediaType}, so it has no fields to pick.`);
  return { status: response.status, lang, source: exampleSource(example, pickJson(example.value, pick)) };
}

/** The samples an example shows: every one, or the named ones in the order
 *  named. A name is a sample's id (`python-2`), language or label. */
export function exampleSamples(operation: ApiOperationPage, names: readonly string[] | undefined): ApiCodeSampleView[] {
  if (!names) return operation.samples;
  return names.map((name) => {
    const key = name.toLowerCase();
    const sample =
      operation.samples.find((candidate) => candidate.id === key) ??
      operation.samples.find((candidate) => candidate.lang.toLowerCase() === key || candidate.label.toLowerCase() === key);
    if (!sample) {
      throw new Error(`nimbus-docs: ${operation.title} has no "${name}" sample. It has: ${operation.samples.map((s) => s.id).join(", ")}.`);
    }
    return sample;
  });
}

/** A sample's fence language, as the reference highlights it. */
export const sampleLang = (lang: string) => (lang === "curl" ? "bash" : lang);

// ── Markdown ────────────────────────────────────────────────────────────────

const longestRun = (text: string) => (text.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);

function fence(lang: string, body: string): string {
  const marks = "`".repeat(Math.max(3, longestRun(body) + 1));
  return `${marks}${lang.replace(/[\s`]+/g, "")}\n${body}\n${marks}`;
}

function inline(text: string): string {
  const marks = "`".repeat(longestRun(text) + 1);
  const pad = /^`|`$/.test(text) || (/^ | $/.test(text) && /[^ ]/.test(text)) ? " " : "";
  return `${marks}${pad}${text}${pad}${marks}`;
}

const cell = (text: string) => text.replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
const label = (text: string) => text.replace(/[[\]\\]/g, "\\$&");
const request = (operation: ApiOperationPage) => inline(`${operation.method.toUpperCase()} ${operation.path}`);
const operationLink = (operation: ApiOperationPage, base: string) =>
  `[${label(operation.title)}](${operationHref(operation, base)}) ${request(operation)}${operation.deprecated ? " (deprecated)" : ""}`;

/** `<ApiExample>`: the operation, every sample, and the response. */
export function apiExampleMarkdown(
  target: CoordinateTarget,
  { samples, response: pick }: { samples?: readonly string[]; response?: readonly string[] | false },
  base: string,
): string {
  const operation = operationOf(target);
  const out = [operationLink(operation, base)];
  for (const sample of exampleSamples(operation, samples)) out.push(`${sample.label}:`, fence(sampleLang(sample.lang), sample.source));
  const response = exampleResponse(operation, pick);
  if (response) out.push(`Response ${inline(response.status)}:`, fence(response.lang, response.source));
  return out.join("\n\n");
}

/** `<ApiFields>`: the table the page shows, with every allowed value. */
/** `<ApiFields>`: a table per run of rows in the same union options, each
 *  after a line naming them. */
export function apiFieldsMarkdown(target: CoordinateTarget, names: readonly string[] | undefined, base: string): string {
  const list = fieldList(target);
  const tables = optionGroups(fieldRows(list, names)).map(({ options, rows }) => {
    const table = ["| Field | Type | Description |", "| --- | --- | --- |", ...rows.map((row) => fieldRowMarkdown(target, row, base))].join("\n");
    if (options.length === 0) return table;
    const names = options.map(({ label: name, when }) => (when ? `when ${inline(when.property)} is ${inline(when.value)} (${name})` : `as ${name}`));
    const heading = names.join(", ");
    return `${heading[0]!.toUpperCase()}${heading.slice(1)}:\n\n${table}`;
  });
  const all = tables.join("\n\n");
  return list.total === undefined ? all : `${all}\n\n[All ${list.total} fields](${operationHref(target.operation, base)})`;
}

function fieldRowMarkdown(target: CoordinateTarget, row: FieldRow, base: string): string {
  const { field, path } = row;
  const href = fieldHref(target.operation, row, base);
  const notes = [field.description ?? ""];
  if (field.enum) notes.push(`One of ${field.enum.map((value) => inline(enumValue(value))).join(", ")}.`);
  if (field.default !== undefined) notes.push(`Default ${inline(JSON.stringify(field.default))}.`);
  for (const more of omittedNotes(target.operation, row, base)) notes.push(`[${label(more.text)}](${more.href}).`);
  const type = [inline(fieldType(field)), field.required && "required", field.deprecated && "deprecated"].filter(Boolean).join(", ");
  return `| ${cell(`[${inline(path)}](${href})`)} | ${cell(type)} | ${cell(notes.filter(Boolean).join(" "))} |`;
}

/** `<ApiOperations>`: one line per operation. */
export function apiOperationsMarkdown(targets: readonly CoordinateTarget[], base: string): string {
  return targets.map((target) => `- ${operationLink(operationOf(target), base)}`).join("\n");
}

// ── Attributes ──────────────────────────────────────────────────────────────

const STRING = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`;
const STRING_LIST = new RegExp(String.raw`^\[\s*(?:(?:${STRING})\s*(?:,\s*(?:${STRING})\s*)*,?\s*)?\]$`);

/** A list of string literals written as an attribute expression
 *  (`["a", 'b']`), or `undefined` when the expression is anything else. */
export function stringList(source: string): string[] | undefined {
  const trimmed = source.trim();
  if (!STRING_LIST.test(trimmed)) return undefined;
  return [...trimmed.matchAll(new RegExp(STRING, "g"))].map(([literal]) =>
    JSON.parse(literal.startsWith("'") ? `"${literal.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"` : literal),
  );
}

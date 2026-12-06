/**
 * Projection: DocsModel (spine IR) → the frozen view-model (`./api-view-types`).
 * One-way — DocsModel in, JsonValue-only shapes out; the spine never crosses the
 * seam, so a slug reads a field, never derives one.
 */

import type {
  ApiFacts,
  Constraints,
  Coordinate,
  DocsModel,
  FieldFacts,
  NavNode,
  Node,
  NodeKind,
  OperationFacts,
  ParameterFacts,
  RequestBodyFacts,
  ResponseFacts,
  ResponseMediaFacts,
  ScalarShape,
  SchemaFacts,
  SectionFacts,
  SecuritySchemeFacts,
  UnionShape,
  VariantRef,
} from "./model.js";
import { operationShape } from "./coordinates.js";
import {
  apiSchemaVersion,
  type ApiAuthView,
  type ApiBreadcrumb,
  type ApiConstraint,
  type ApiFieldView,
  type ApiIndexGroup,
  type ApiIndexSection,
  type ApiNav,
  type ApiNavItem,
  type ApiNodeKind,
  type ApiOperationPage,
  type ApiOperationRef,
  type ApiPageBase,
  type ApiPageIndexEntry,
  type ApiPageProps,
  type ApiParamGroup,
  type ApiRef,
  type ApiRequestBodyView,
  type ApiResponseMediaView,
  type ApiResponseView,
  type ApiRootIndex,
  type ApiRootPage,
  type ApiRouteProvenance,
  type ApiScalarView,
  type ApiSchemaPage,
  type ApiSectionPage,
  type ApiTypeShape,
  type ApiUnionView,
  type ApiVariant,
  type JsonValue,
} from "./api-view-types.js";
import type { ApiExtensionValues } from "../../types.js";
import { renderMarkdown } from "../../markdown/render.js";
import { toDocumentHref } from "../url.js";
import { apiPrevNext } from "./nav-bounds.js";
import { tryItInfo } from "../try-it/info.js";

export * from "./api-view-types.js";

// ── projection ───────────────────────────────────────────────────────────────

const PARAM_LOCATIONS = ["path", "query", "header", "cookie"] as const;
const PARAM_LABELS: Record<(typeof PARAM_LOCATIONS)[number], string> = {
  path: "Path parameters",
  query: "Query parameters",
  header: "Header parameters",
  cookie: "Cookie parameters",
};

/**
 * A view over one model that indexes children by parent once, so projection is
 * a linear walk rather than a filter-per-node scan.
 */
const pageReferenceModels = new WeakSet<DocsModel>();

/** Build-only mode: preserve page identity while leaving URL context to the reader. */
export function setApiModelPageReferences(
  model: DocsModel,
  enabled: boolean,
): void {
  if (enabled) pageReferenceModels.add(model);
  else pageReferenceModels.delete(model);
  viewCache.delete(model);
  navBaseCache.delete(model);
}

class ModelView {
  private readonly childrenByParent = new Map<Coordinate, Node[]>();
  private readonly apiFacts: ApiFacts | undefined;

  constructor(readonly model: DocsModel) {
    for (const node of model.nodes.values()) {
      if (node.parent === null) continue;
      const bucket = this.childrenByParent.get(node.parent);
      if (bucket) bucket.push(node);
      else this.childrenByParent.set(node.parent, [node]);
    }
    const root = model.nodes.get(model.collection);
    this.apiFacts = root?.facts.kind === "api" ? root.facts : undefined;
  }

  node(coordinate: Coordinate): Node | undefined {
    return this.model.nodes.get(coordinate);
  }

  childrenOf(coordinate: Coordinate): Node[] {
    return this.childrenByParent.get(coordinate) ?? [];
  }

  securityScheme(name: string): SecuritySchemeFacts | undefined {
    return this.apiFacts?.securitySchemes?.[name];
  }

  /** The page's link, shaped by Astro's `trailingSlash` and `build.format`.
   *  In query mode every same-version link carries the version's query. */
  href(coordinate: Coordinate): string {
    if (pageReferenceModels.has(this.model))
      return `nimbus-ref:v1:${Buffer.from(coordinate, "utf8").toString("base64url")}`;
    return `${toDocumentHref(this.routePath(coordinate) || "/")}${this.model.urlQuery ?? ""}`;
  }

  private routePath(coordinate: Coordinate): string {
    const slug = this.model.pages.slugs.get(coordinate);
    const base =
      this.model.urlBasePath ?? this.model.mountPath ?? `/${this.model.collection}`;
    if (slug === undefined || slug === "") return base;
    return `${base}/${slug}`;
  }

  /** Whether the coordinate has a page of its own (a route + Markdown version). Nav-only
   *  grouping nodes (x-tagGroups categories) do not. */
  hasPage(coordinate: Coordinate): boolean {
    return this.model.pages.pages.has(coordinate);
  }

  markdownHref(coordinate: Coordinate): string | undefined {
    if (pageReferenceModels.has(this.model)) return undefined;
    // A non-default query-mode page has no per-page Markdown affordance:
    // only default-version entries publish twins, and this page's
    // version-free `.md` URL would be another version's content.
    if (this.model.urlQuery) return undefined;
    return `${this.routePath(coordinate)}/index.md`;
  }
}

const viewCache = new WeakMap<DocsModel, ModelView>();
function viewOf(model: DocsModel): ModelView {
  let view = viewCache.get(model);
  if (!view) {
    view = new ModelView(model);
    viewCache.set(model, view);
  }
  return view;
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** RFC 4648 base32 (lowercase, unpadded) of a string's UTF-16 code units, two
 *  bytes each. A JS string IS its sequence of UTF-16 code units, so this is a
 *  genuine bijection on *every* string — unlike a UTF-8 encoding, which folds
 *  lone surrogates onto U+FFFD and would collide. The alphabet excludes `-`, so
 *  the result is a lossless, injective, fragment-safe anchor disambiguator. */
function base32(input: string): string {
  let bits = 0;
  let value = 0;
  let out = "";
  const push = (byte: number): void => {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  };
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    push((code >>> 8) & 0xff);
    push(code & 0xff);
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/**
 * URL-fragment-safe anchor from an opaque coordinate. Case is preserved (the
 * grammar permits case-only identifiers), `.`/`_`/`-` survive, and every other run of
 * characters collapses to a single `-`. Coordinates are globally unique, so a
 * lossless projection is already injective; when the cleaning step is *lossy*
 * (a disallowed character was rewritten) a `--` separator and a base32 encoding
 * of the *raw* coordinate are appended. `cleaned` never contains `--` (runs of
 * `-` are collapsed and the ends are trimmed) and base32 never emits `-`, so the
 * first `--` unambiguously splits anchor into prefix and a bijective suffix: the
 * raw coordinate — hence the anchor — is recoverable. This is true injectivity
 * over *every* JS string (the suffix encodes UTF-16 code units, not folded
 * UTF-8), not mere collision resistance, and anchors are permanent once shipped.
 */
export function coordinateAnchor(coordinate: string): string {
  const cleaned = coordinate
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  if (cleaned === coordinate && cleaned.length > 0) return cleaned;
  return `${cleaned || "root"}--${base32(coordinate)}`;
}

function leafName(coordinate: Coordinate): string {
  const dot = coordinate.lastIndexOf(".");
  return dot === -1 ? coordinate : coordinate.slice(dot + 1);
}

// Derived from the canonical `type` label so it can never disagree with it.
function typeShapeOf(type: string): ApiTypeShape | undefined {
  if (type.startsWith("array<") && type.endsWith(">")) {
    return { kind: "array", inner: type.slice("array<".length, -1) };
  }
  if (type.startsWith("map<") && type.endsWith(">")) {
    return { kind: "map", inner: type.slice("map<".length, -1) };
  }
  return undefined;
}

function statusClassOf(status: string): ApiResponseView["statusClass"] {
  switch (status.trim()[0]) {
    case "1":
      return "info";
    case "2":
      return "success";
    case "3":
      return "redirect";
    case "4":
      return "client-error";
    case "5":
      return "server-error";
    default:
      return undefined;
  }
}

/** Authored overlay annotation wins; otherwise the spec-derived fact. */
function descriptionOf(node: Node): string | undefined {
  if (node.annotations.description) return node.annotations.description;
  const f = node.facts;
  if ("description" in f && typeof f.description === "string" && f.description) {
    return f.description;
  }
  return undefined;
}

function labelFor(node: Node): string {
  const f = node.facts;
  if (f.kind === "operation") return f.summary ?? node.id;
  if (f.kind === "section") return f.displayName ?? f.name;
  if (f.kind === "schema") return f.name;
  if (f.kind === "api") return f.title ?? node.id;
  return node.id;
}

/** Stable required-first, then declaration (insertion) order. */
function requiredFirst(nodes: Node[]): Node[] {
  return nodes
    .map((node, index) => ({ node, index }))
    .sort((a, b) => {
      const ar = fieldRequired(a.node) ? 0 : 1;
      const br = fieldRequired(b.node) ? 0 : 1;
      return ar - br || a.index - b.index;
    })
    .map((entry) => entry.node);
}

function fieldRequired(node: Node): boolean {
  const f = node.facts;
  return (f.kind === "field" || f.kind === "parameter") && f.required;
}

function toJsonValue(value: unknown, seen: WeakSet<object>): JsonValue | undefined {
  if (value === null) return null;
  const t = typeof value;
  if (t === "string") return value as string;
  if (t === "boolean") return value as boolean;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (t === "bigint") return (value as bigint).toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    if (seen.has(value)) return null;
    seen.add(value);
    const out = value.map((v) => {
      const coerced = toJsonValue(v, seen);
      return coerced === undefined ? null : coerced;
    });
    seen.delete(value);
    return out;
  }
  if (t === "object") {
    const obj = value as Record<string, unknown>;
    if (seen.has(obj)) return null;
    seen.add(obj);
    const out: { [key: string]: JsonValue } = {};
    for (const [key, v] of Object.entries(obj)) {
      const coerced = toJsonValue(v, seen);
      if (coerced !== undefined) out[key] = coerced;
    }
    seen.delete(obj);
    return out;
  }
  return undefined;
}

function jsonOrOmit(value: unknown): JsonValue | undefined {
  if (value === undefined) return undefined;
  return toJsonValue(value, new WeakSet());
}

function jsonArrayOrOmit(values: unknown[] | undefined): JsonValue[] | undefined {
  if (!values || values.length === 0) return undefined;
  const seen = new WeakSet<object>();
  const out = values.map((v) => {
    const coerced = toJsonValue(v, seen);
    return coerced === undefined ? null : coerced;
  });
  return out;
}

function constraintOrOmit(
  facts: FieldFacts | ParameterFacts,
): ApiConstraint | undefined {
  return constraintView(facts.constraints);
}

function constraintView(c: Constraints | undefined): ApiConstraint | undefined {
  if (!c) return undefined;
  const out: ApiConstraint = {};
  if (typeof c.format === "string") out.format = c.format;
  if (Number.isFinite(c.minimum)) out.minimum = c.minimum as number;
  if (Number.isFinite(c.maximum)) out.maximum = c.maximum as number;
  if (Number.isFinite(c.minLength)) out.minLength = c.minLength as number;
  if (Number.isFinite(c.maxLength)) out.maxLength = c.maxLength as number;
  if (typeof c.pattern === "string") out.pattern = c.pattern;
  return Object.keys(out).length > 0 ? out : undefined;
}

function scalarView(shape: ScalarShape): ApiScalarView {
  const out: ApiScalarView = { type: shape.type };
  const constraints = constraintView(shape.constraints);
  if (constraints) out.constraints = constraints;
  const enumValues = jsonArrayOrOmit(shape.enum);
  if (enumValues) out.enum = enumValues;
  const def = jsonOrOmit(shape.default);
  if (def !== undefined) out.default = def;
  const example = jsonOrOmit(shape.example);
  if (example !== undefined) out.example = example;
  if (shape.nullable) out.nullable = true;
  return out;
}

/** A branch as its label and link only. Links follow pages, not nodes: with
 *  `schemaPages: false` the schema node still exists (so its properties preview
 *  inline) but has no page to link to. */
function variantLink(view: ModelView, v: VariantRef): ApiVariant {
  const resolved = v.coordinate && view.node(v.coordinate) ? v.coordinate : undefined;
  const out: ApiVariant = { label: v.label };
  if (v.name) out.name = v.name;
  if (v.title) out.title = v.title;
  const enumValues = jsonArrayOrOmit(v.enum);
  if (enumValues) out.enum = enumValues;
  if (v.description) out.description = v.description;
  if (resolved && view.hasPage(resolved)) out.href = view.href(resolved);
  return out;
}

function variantView(
  view: ModelView,
  v: VariantRef,
  inlineFields = false,
  seen: ReadonlySet<Coordinate> = new Set(),
  openNamed = inlineFields,
  linkPaged = false,
): ApiVariant {
  const out = variantLink(view, v);
  const resolved = v.coordinate && view.node(v.coordinate) ? v.coordinate : undefined;
  if (!resolved || seen.has(resolved)) return out;
  // A named schema with its own page is shown there: here it links.
  if (linkPaged && v.name && view.hasPage(resolved)) return out;
  const facts = view.node(resolved)!.facts;
  const nested = facts.kind === "schema" || facts.kind === "variant" ? facts.union : undefined;
  // An option can have fields beside a union of its own (`allOf: [{ oneOf },
  // { properties }]`): it shows both, fields first.
  if (nested) {
    // A named union opens one level and its own named unions stay labels:
    // named schemas form a DAG, and opening every one per path is exponential.
    if (openNamed || !v.name) {
      // Inside a named option's preview, named schemas with pages link.
      out.union = unionView(view, nested, inlineFields, new Set([...seen, resolved]), openNamed && !v.name, linkPaged || Boolean(v.name));
    }
  }
  if (inlineFields || facts.kind === "variant") {
    // `seen` is the path of branches above; a repeat stays a label. The preview
    // passes `false` so a named union among these properties stays a label.
    const fields = boundFields(topLevelFields(view, resolved, false, new Set([...seen, resolved]))).fields;
    if (fields.length > 0) out.fields = fields;
  }
  if (v.name) unanchorVariant(out);
  return out;
}

/** How many distinct named schemas a union chooses between, mapped ones included. */
function namedAlternatives(shape: UnionShape): number {
  const names = [...shape.variants, ...(shape.mapping ?? []).map((m) => m.variant)].map((v) => v.name);
  return new Set(names.filter(Boolean)).size;
}

function unanchorVariant(v: ApiVariant): void {
  for (const f of v.fields ?? []) unanchorField(f);
  for (const inner of v.union?.variants ?? []) unanchorVariant(inner);
}

function unanchorField(f: ApiFieldView): void {
  delete f.anchor;
  for (const child of f.children) unanchorField(child);
  for (const inner of f.union?.variants ?? []) unanchorVariant(inner);
}

function unionView(
  view: ModelView,
  shape: UnionShape,
  inlineFields = false,
  seen: ReadonlySet<Coordinate> = new Set(),
  openNamed = inlineFields,
  linkPaged = false,
): ApiUnionView {
  // With a discriminator mapping the explorer lists the mapped branches from
  // `mapping`, then the branches no mapping value selects. A mapped branch is
  // opened once, under `mapping`; its entry in `variants` stays a label and link.
  const mapped = new Set((shape.mapping ?? []).map((m) => m.variant.name).filter(Boolean));
  const hasMapping = mapped.size > 0;
  const out: ApiUnionView = {
    kind: shape.kind,
    variants: shape.variants.map((v) =>
      hasMapping && v.name && mapped.has(v.name)
        ? variantLink(view, v)
        : variantView(view, v, inlineFields, seen, openNamed, linkPaged),
    ),
  };
  if (shape.discriminator) out.discriminator = shape.discriminator;
  if (shape.mapping && shape.mapping.length > 0) {
    out.mapping = shape.mapping.map((m) => ({
      value: m.value,
      variant: variantView(view, m.variant, inlineFields, seen, inlineFields, linkPaged),
    }));
  }
  return out;
}

/**
 * Per-container inline-field ceiling — a last-resort safety net, NOT a routine
 * collapse. Across the 10,379-page Cloudflare documentation set the largest page carries
 * 848 fields (p99.9 = 694), so at 1000 this never fires on any real spec
 * measured; it exists only to bound a pathological spec (a container with
 * thousands of siblings) so generated Markdown cannot blow past a sane size.
 * Depth has no numeric bound: the walk stops at a schema already on the current
 * path or at `FIELD_WALK_CEILING` nodes, and the projection opens a named union
 * one level (see `variantView`). Kept fields are
 * required-first then source order (see `requiredFirst`), so a truncated
 * container stays byte-reproducible across builds — load-bearing for the
 * markdown-diff use case.
 */
const FIELD_INLINE_CEILING = 1000;

/** Cap a built field list at the ceiling, reporting the true total so a renderer
 *  can show how many were omitted. A no-op below the ceiling (the common case). */
function boundFields(all: ApiFieldView[]): {
  fields: ApiFieldView[];
  truncated: boolean;
  total: number;
} {
  if (all.length <= FIELD_INLINE_CEILING) {
    return { fields: all, truncated: false, total: all.length };
  }
  return { fields: all.slice(0, FIELD_INLINE_CEILING), truncated: true, total: all.length };
}

// `allowInline` governs whether a field's named union branches preview (it is
// forwarded to `unionView`); inline branches and ordinary object children
// always open. `seen` is the path of union branches above this field, so a
// branch that reappears inside its own fields stays a label.
function fieldView(
  view: ModelView,
  node: Node,
  allowInline = true,
  seen: ReadonlySet<Coordinate> = new Set(),
  nested = false,
): ApiFieldView {
  const f = node.facts as FieldFacts | ParameterFacts;
  const childNodes = view
    .childrenOf(node.id)
    .filter((n) => n.kind === "field");
  const ordered = requiredFirst(childNodes);
  const bounded = boundFields(ordered.map((child) => fieldView(view, child, allowInline, seen, true)));

  const out: ApiFieldView = {
    coordinate: node.id,
    name: f.name ?? leafName(node.id),
    type: f.type,
    required: f.required,
    anchor: coordinateAnchor(node.id),
    children: bounded.fields,
    childCount: bounded.total,
    truncated: bounded.truncated,
  };

  const typeShape = typeShapeOf(f.type);
  if (typeShape) out.typeShape = typeShape;
  if (f.deprecated) out.deprecated = true;
  if (f.nullable) out.nullable = true;
  const constraints = constraintOrOmit(f);
  if (constraints) out.constraints = constraints;
  const def = jsonOrOmit(f.default);
  if (def !== undefined) out.default = def;
  const enumValues = jsonArrayOrOmit(f.enum);
  if (enumValues) out.enum = enumValues;
  const example = jsonOrOmit(f.example);
  if (example !== undefined) out.example = example;
  const description = descriptionOf(node);
  if (description) {
    out.description = description;
    out.descriptionHtml = renderMarkdown(description);
  }
  // A named schema with its own page is previewed only where a page's own field
  // chooses between several (an A, MX or CNAME record); elsewhere, such as an
  // "id or the whole object" field, it links to its page. Without a page, a
  // preview is the only place its fields appear, so it always previews.
  if (f.union) out.union = unionView(view, f.union, allowInline, seen, allowInline, nested || namedAlternatives(f.union) < 2);
  if (f.typeRef?.coordinate && view.hasPage(f.typeRef.coordinate)) {
    out.typeRef = { label: f.typeRef.label, href: view.href(f.typeRef.coordinate) };
  }
  if (f.typeRef && !f.type.startsWith("map<")) out.typeName = f.typeRef.label;
  if (f.namedArray && out.typeName) out.namedArray = true;
  const extensions = extensionsView(f.extensions);
  if (extensions) out.extensions = extensions;

  return out;
}

function extensionsView(values: Record<string, unknown> | undefined): ApiExtensionValues | undefined {
  if (!values) return undefined;
  const out: Record<string, JsonValue> = {};
  for (const [name, value] of Object.entries(values)) out[name] = jsonOrOmit(value) ?? null;
  return out as ApiExtensionValues;
}

function topLevelFields(
  view: ModelView,
  parent: Coordinate,
  allowInline = true,
  seen: ReadonlySet<Coordinate> = new Set(),
): ApiFieldView[] {
  const fields = view.childrenOf(parent).filter((n) => n.kind === "field");
  return requiredFirst(fields).map((node) => fieldView(view, node, allowInline, seen));
}

function paramGroups(view: ModelView, opCoord: Coordinate): ApiParamGroup[] {
  const params = view.childrenOf(opCoord).filter((n) => n.kind === "parameter");
  const groups: ApiParamGroup[] = [];
  for (const location of PARAM_LOCATIONS) {
    const inLocation = params.filter(
      (n) => (n.facts as ParameterFacts).location === location,
    );
    if (inLocation.length === 0) continue;
    const bounded = boundFields(requiredFirst(inLocation).map((node) => fieldView(view, node)));
    const group: ApiParamGroup = {
      location,
      label: PARAM_LABELS[location],
      anchor: coordinateAnchor(`parameters-${location}`),
      fields: bounded.fields,
    };
    if (bounded.truncated) group.truncated = { total: bounded.total };
    groups.push(group);
  }
  return groups;
}

function authView(view: ModelView, auth: OperationFacts["auth"]): ApiAuthView[][] {
  return auth.map((alternative) =>
    alternative.map((requirement) => {
      const scheme = view.securityScheme(requirement.scheme);
      const out: ApiAuthView = {
        scheme: requirement.scheme,
        scopes: [...requirement.scopes],
      };
      if (scheme?.type) out.type = scheme.type;
      if (scheme?.in) out.in = scheme.in;
      const headerName = deriveHeaderName(scheme);
      if (headerName) out.headerName = headerName;
      if (scheme?.bearerFormat) out.bearerFormat = scheme.bearerFormat;
      if (scheme?.type === "http" && typeof scheme.scheme === "string") out.httpScheme = scheme.scheme.toLowerCase();
      return out;
    }),
  );
}

function deriveHeaderName(scheme: SecuritySchemeFacts | undefined): string | undefined {
  if (!scheme) return undefined;
  if (scheme.type === "apiKey" && scheme.in === "header") return scheme.name;
  if (scheme.type === "http") return "Authorization";
  return undefined;
}

/** One non-primary media node (request body or response media) → its view.
 *  Both kinds share a shape: fields as child nodes, plus optional union/example. */
function mediaView(
  view: ModelView,
  node: Node,
  f: RequestBodyFacts | ResponseMediaFacts,
  anchor: string,
): ApiRequestBodyView | ApiResponseMediaView {
  const bounded = boundFields(topLevelFields(view, node.id));
  const union = f.union ? unionView(view, f.union, true) : undefined;
  const exampleValue = f.example ? jsonOrOmit(f.example.value) : undefined;
  const body: ApiRequestBodyView = {
    mediaType: f.mediaType,
    anchor,
    fields: bounded.fields,
  };
  if (bounded.truncated) body.truncated = { total: bounded.total };
  if (union) body.union = union;
  if (f.scalar) body.scalar = scalarView(f.scalar);
  if (f.example && exampleValue !== undefined) {
    body.example = { mediaType: f.example.mediaType, value: exampleValue };
  }
  return body;
}

function additionalBodyViews(view: ModelView, opCoord: Coordinate): ApiRequestBodyView[] {
  return view
    .childrenOf(opCoord)
    .filter((n) => n.kind === "requestBody")
    .map((node) =>
      mediaView(
        view,
        node,
        node.facts as RequestBodyFacts,
        coordinateAnchor(`requestBody-${leafName(node.id)}`),
      ),
    );
}

function additionalMediaViews(
  view: ModelView,
  respCoord: Coordinate,
  status: string,
): ApiResponseMediaView[] {
  return view
    .childrenOf(respCoord)
    .filter((n) => n.kind === "responseMedia")
    .map((node) =>
      mediaView(
        view,
        node,
        node.facts as ResponseMediaFacts,
        coordinateAnchor(`response-${status}-${leafName(node.id)}`),
      ),
    );
}

function responseViews(view: ModelView, opCoord: Coordinate): ApiResponseView[] {
  const responses = view.childrenOf(opCoord).filter((n) => n.kind === "response");
  return responses.map((node) => {
    const f = node.facts as ResponseFacts;
    const bounded = boundFields(topLevelFields(view, node.id));
    const out: ApiResponseView = {
      coordinate: node.id,
      status: f.status,
      anchor: coordinateAnchor(`response-${f.status}`),
      fields: bounded.fields,
    };
    if (f.headers?.length) {
      out.headers = f.headers.map((header) => {
        const field: ApiFieldView = {
          ...scalarView(header),
          coordinate: `${node.id}#header/${header.name}`,
          name: header.name,
          required: header.required,
          children: [],
          childCount: 0,
          truncated: false,
        };
        if (header.deprecated) field.deprecated = true;
        if (header.description) {
          field.description = header.description;
          field.descriptionHtml = renderMarkdown(header.description);
        }
        return field;
      });
    }
    const statusClass = statusClassOf(f.status);
    if (statusClass) out.statusClass = statusClass;
    if (bounded.truncated) out.truncated = { total: bounded.total };
    if (f.description) {
      out.description = f.description;
      out.descriptionHtml = renderMarkdown(f.description);
    }
    if (f.union) out.bodyUnion = unionView(view, f.union, true);
    if (f.scalar) out.scalar = scalarView(f.scalar);
    if (f.example) {
      const value = jsonOrOmit(f.example.value);
      if (value !== undefined) out.example = { mediaType: f.example.mediaType, value };
    }
    if (f.mediaType) out.mediaType = f.mediaType;
    const additionalMedia = additionalMediaViews(view, node.id, f.status);
    if (additionalMedia.length > 0) out.additionalMedia = additionalMedia;
    return out;
  });
}

function breadcrumbs(view: ModelView, node: Node): ApiBreadcrumb[] {
  const trail: ApiBreadcrumb[] = [];
  const seen = new Set<Coordinate>();
  let cursor = node.parent;
  while (cursor) {
    if (seen.has(cursor)) break;
    seen.add(cursor);
    const parent = view.node(cursor);
    if (!parent) break;
    // A nav-only grouping ancestor (an x-tagGroups category) has no page, so it
    // is skipped as a crumb — but its own ancestors still count.
    if (view.hasPage(parent.id)) {
      trail.unshift({ label: labelFor(parent), href: view.href(parent.id) });
    }
    cursor = parent.parent;
  }
  return trail;
}

function base(view: ModelView, node: Node): ApiPageBase {
  const out: ApiPageBase = {
    apiSchemaVersion,
    collection: view.model.collection,
    coordinate: node.id,
    href: view.href(node.id),
    markdownHref: view.markdownHref(node.id),
    title: labelFor(node),
    breadcrumbs: breadcrumbs(view, node),
  };
  const description = descriptionOf(node);
  if (description) {
    out.description = description;
    out.descriptionHtml = renderMarkdown(description);
  }
  return out;
}

function refFor(view: ModelView, node: Node): ApiRef {
  return { label: labelFor(node), href: view.href(node.id) };
}

// Child sections a page can link to. A section without a page (an x-tagGroups
// category) would otherwise link to the API root, so its own children stand in.
function sectionRefs(view: ModelView, parent: Coordinate): ApiRef[] {
  return view
    .childrenOf(parent)
    .filter((n) => n.kind === "section")
    .flatMap((n) =>
      view.hasPage(n.id) ? [refFor(view, n)] : sectionRefs(view, n.id),
    );
}

function protocolString(
  protocol: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = protocol[key];
  return typeof value === "string" ? value : undefined;
}

function operationRef(view: ModelView, node: Node, withDescription: boolean): ApiOperationRef {
  const f = node.facts as OperationFacts;
  const webhook = protocolString(f.protocol, "webhook");
  const ref: ApiOperationRef = {
    ...refFor(view, node),
    method: protocolString(f.protocol, "method") ?? "",
    path: protocolString(f.protocol, "path") ?? webhook ?? "",
  };
  const description = withDescription ? descriptionOf(node) : undefined;
  if (description) ref.description = description;
  if (f.deprecated) ref.deprecated = true;
  if (webhook !== undefined) ref.webhook = true;
  return ref;
}

// A node's operations and subsections for the API home. A subsection without
// a page (an x-tagGroups category) hands its own operations and subsections
// up, so every operation is listed exactly once.
function indexChildren(
  view: ModelView,
  parent: Coordinate,
): { operations: ApiOperationRef[]; sections: ApiIndexSection[] } {
  const operations: ApiOperationRef[] = [];
  const sections: ApiIndexSection[] = [];
  for (const child of view.childrenOf(parent)) {
    if (child.kind === "operation") operations.push(operationRef(view, child, false));
    else if (child.kind === "section") {
      if (view.hasPage(child.id)) sections.push(indexSection(view, child));
      else {
        const inner = indexChildren(view, child.id);
        operations.push(...inner.operations);
        sections.push(...inner.sections);
      }
    }
  }
  return { operations, sections };
}

function indexSection(view: ModelView, node: Node): ApiIndexSection {
  const section: ApiIndexSection = {
    ref: refFor(view, node),
    anchor: coordinateAnchor(node.id),
    ...indexChildren(view, node.id),
  };
  const description = descriptionOf(node);
  if (description) section.description = description;
  return section;
}

function rootIndex(view: ModelView, root: Node): ApiRootIndex {
  const grouped: Array<{ order: number; group: ApiIndexGroup }> = [];
  const ungrouped: ApiIndexGroup = { label: null, anchor: "more", sections: [], operations: [] };
  const operations: ApiOperationRef[] = [];
  const webhooks: ApiOperationRef[] = [];
  for (const child of view.childrenOf(root.id)) {
    if (child.kind === "operation") {
      const ref = operationRef(view, child, false);
      (ref.webhook ? webhooks : operations).push(ref);
      continue;
    }
    if (child.kind !== "section") continue;
    const order = (child.facts as SectionFacts).group;
    if (order !== undefined) {
      const group: ApiIndexGroup = {
        label: labelFor(child),
        anchor: coordinateAnchor(child.id),
        ...indexChildren(view, child.id),
      };
      if (view.hasPage(child.id)) group.ref = refFor(view, child);
      grouped.push({ order, group });
    } else if (view.hasPage(child.id)) {
      ungrouped.sections.push(indexSection(view, child));
    } else {
      const inner = indexChildren(view, child.id);
      ungrouped.operations.push(...inner.operations);
      ungrouped.sections.push(...inner.sections);
    }
  }
  const groups = grouped.sort((a, b) => a.order - b.order).map(({ group }) => group);
  if (ungrouped.sections.length > 0 || ungrouped.operations.length > 0) groups.push(ungrouped);
  return { groups, operations, webhooks };
}

export function projectPageProps(
  model: DocsModel,
  coordinate: Coordinate,
): ApiPageProps {
  return projectPageWithView(viewOf(model), coordinate);
}

// A `ModelView` indexes every node's children up front, so building one per page
// is O(nodes) per call. Callers that project many pages in a row (the citation
// index) build ONE view and reuse it here — O(nodes) once, not once per page.
function projectPageWithView(
  view: ModelView,
  coordinate: Coordinate,
): ApiPageProps {
  const node = view.node(coordinate);
  if (!node) throw new Error(`No API node for coordinate "${coordinate}".`);
  // A node without a page (a schema under `schemaPages: false`, an x-tagGroups
  // category) has no route of its own; projecting it would hand back the API
  // root's href and Markdown URL as if they were its own.
  if (!view.hasPage(coordinate)) {
    throw new Error(
      `Coordinate "${coordinate}" is a ${node.kind} node, which is not a page` +
        (node.kind === "schema" ? " (schema pages are off for this collection)." : "."),
    );
  }

  switch (node.kind) {
    case "operation": {
      const f = node.facts as OperationFacts;
      const method = protocolString(f.protocol, "method") ?? "";
      const webhookKey = protocolString(f.protocol, "webhook");
      const path = protocolString(f.protocol, "path") ?? webhookKey ?? "";
      const bodyFields = boundFields(topLevelFields(view, node.id));
      const page: ApiOperationPage = {
        ...base(view, node),
        kind: "operation",
        method,
        path,
        auth: authView(view, f.auth),
        parameters: paramGroups(view, node.id),
        body: bodyFields.fields,
        responses: responseViews(view, node.id),
        samples: f.samples.map((s) => ({ id: s.id, lang: s.lang, label: s.label, source: s.source })),
      };
      if (bodyFields.truncated) page.bodyTruncated = { total: bodyFields.total };
      const extensions = extensionsView(f.extensions);
      if (extensions) page.extensions = extensions;
      if (f.example) {
        const value = jsonOrOmit(f.example.value);
        if (value !== undefined) page.example = { mediaType: f.example.mediaType, value };
      }
      if (f.requestExamples) {
        const requestExamples = f.requestExamples.flatMap((example) => {
          const value = jsonOrOmit(example.value);
          return value === undefined ? [] : [{ ...example, value }];
        });
        if (requestExamples.length > 0) page.requestExamples = requestExamples;
      }
      if (f.bodyUnion) page.bodyUnion = unionView(view, f.bodyUnion, true);
      if (f.bodyScalar) page.bodyScalar = scalarView(f.bodyScalar);
      if (f.bodyMediaType) page.bodyMediaType = f.bodyMediaType;
      if (f.bodyRequired !== undefined) page.bodyRequired = f.bodyRequired;
      if (f.bodyDescription) {
        page.bodyDescription = f.bodyDescription;
        page.bodyDescriptionHtml = renderMarkdown(f.bodyDescription);
      }
      const additionalBodies = additionalBodyViews(view, node.id);
      if (additionalBodies.length > 0) page.additionalBodies = additionalBodies;
      if (f.server) page.server = f.server.replace(/\/+$/, "");
      if (f.tryIt && view.model.tryIt) page.tryIt = tryItInfo(f.tryIt.plan, f.tryIt.file, view.model.tryIt);
      if (webhookKey !== undefined) page.isWebhook = true;
      if (f.deprecated) page.deprecated = true;
      return page;
    }
    case "schema": {
      const f = node.facts as SchemaFacts;
      const schemaFields = boundFields(topLevelFields(view, node.id, true, new Set([node.id])));
      const page: ApiSchemaPage = {
        ...base(view, node),
        kind: "schema",
        fields: schemaFields.fields,
      };
      if (schemaFields.truncated) page.truncated = { total: schemaFields.total };
      if (f.scalar) page.scalar = scalarView(f.scalar);
      if (f.union) page.union = unionView(view, f.union, false, new Set([node.id]));
      return page;
    }
    case "section": {
      const operations = view
        .childrenOf(node.id)
        .filter((n) => n.kind === "operation")
        .map((n) => operationRef(view, n, true));
      const page: ApiSectionPage = {
        ...base(view, node),
        kind: "section",
        operations,
      };
      const sections = sectionRefs(view, node.id);
      if (sections.length > 0) page.sections = sections;
      return page;
    }
    case "api": {
      const f = node.facts as ApiFacts;
      const sections = sectionRefs(view, node.id);
      const page: ApiRootPage = {
        ...base(view, node),
        kind: "api",
        servers: [...f.servers],
        sections,
        index: rootIndex(view, node),
      };
      if (f.version) page.version = f.version;
      return page;
    }
    default:
      throw new Error(
        `Coordinate "${coordinate}" is a ${node.kind} node, which is not a page.`,
      );
  }
}

function ancestorsOf(view: ModelView, coordinate: Coordinate): Set<Coordinate> {
  const out = new Set<Coordinate>();
  let cursor = view.node(coordinate)?.parent ?? null;
  while (cursor) {
    if (out.has(cursor)) break;
    out.add(cursor);
    cursor = view.node(cursor)?.parent ?? null;
  }
  return out;
}

const NAV_KINDS = new Set<NodeKind>(["api", "section", "operation", "schema"]);

function navKind(kind: NodeKind): ApiNodeKind {
  return NAV_KINDS.has(kind) ? (kind as ApiNodeKind) : "section";
}

// The flagless nav tree is invariant per model — only `active`/`expanded`
// vary per page. Building it walks every node (protocol lookups, hrefs), so at
// 10k pages we build it ONCE and overlay the per-page flags along the active
// path (O(depth), not O(tree)); off-path subtrees are shared by reference.
const navBaseCache = new WeakMap<DocsModel, ApiNavItem[]>();

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** The sidebar group that lists webhooks. Not a model coordinate: no
 *  coordinate contains a space, so it can't collide with one. */
const WEBHOOKS_NAV = "webhooks group";

function webhookCoordinates(model: DocsModel): Coordinate[] {
  const view = viewOf(model);
  return [...model.pages.pages].filter((coordinate) => {
    const node = view.node(coordinate);
    return node?.facts.kind === "operation" && protocolString(node.facts.protocol, "webhook") !== undefined;
  });
}

function projectNavBase(model: DocsModel): ApiNavItem[] {
  const cached = navBaseCache.get(model);
  if (cached) return cached;

  const view = viewOf(model);
  const toItem = (nav: NavNode): ApiNavItem => {
    const node = view.node(nav.coordinate);
    const item: ApiNavItem = {
      coordinate: nav.coordinate,
      label: nav.label,
      kind: navKind(nav.kind),
      children: nav.children.map(toItem),
    };
    // Nav-only grouping nodes (x-tagGroups categories) carry no page, so they
    // get no href — the row renders as a disclosure header, not a link.
    if (view.hasPage(nav.coordinate)) {
      item.href = view.href(nav.coordinate);
    }
    if (node?.facts.kind === "operation") {
      const method = protocolString(node.facts.protocol, "method");
      if (method) item.method = method;
      if (node.facts.deprecated) item.deprecated = true;
    }
    return item;
  };

  const base = model.nav.roots.map(toItem);
  // Webhooks belong to no tag, so the parsed nav never holds them: they get a
  // closing "Webhooks" group of their own, in spec order.
  const webhooks = webhookCoordinates(model);
  if (webhooks.length > 0) {
    base.push({
      coordinate: WEBHOOKS_NAV,
      label: "Webhooks",
      kind: "section",
      children: webhooks.map((coordinate) =>
        toItem({ coordinate, label: labelFor(view.node(coordinate)!), kind: "operation", children: [] }),
      ),
    });
  }
  deepFreeze(base);
  navBaseCache.set(model, base);
  return base;
}

export function projectNav(
  model: DocsModel,
  activeCoordinate?: Coordinate,
): ApiNav {
  const base = projectNavBase(model);

  if (!activeCoordinate) {
    return { apiSchemaVersion, collection: model.collection, items: base };
  }

  const ancestors = ancestorsOf(viewOf(model), activeCoordinate);
  // A webhook's group is a sidebar-only parent.
  if (base.some((item) => item.coordinate === WEBHOOKS_NAV && item.children.some((c) => c.coordinate === activeCoordinate))) {
    ancestors.add(WEBHOOKS_NAV);
  }
  const onPath = new Set<Coordinate>(ancestors);
  onPath.add(activeCoordinate);

  const overlay = (item: ApiNavItem): ApiNavItem => {
    // Off the active path — neither this node nor any descendant is flagged, so
    // hand back the shared base node untouched (the hot path at scale).
    if (!onPath.has(item.coordinate)) return item;
    const next: ApiNavItem = { ...item, children: item.children.map(overlay) };
    if (item.coordinate === activeCoordinate) next.active = true;
    if (ancestors.has(item.coordinate)) next.expanded = true;
    return next;
  };

  const prevNext = apiPrevNext(base, activeCoordinate);
  return {
    apiSchemaVersion,
    collection: model.collection,
    items: base.map(overlay),
    ...(prevNext && { prevNext }),
  };
}

/** Coordinate → `resource-action-v1` route provenance for every operation page routed
 *  through a policy. Empty for legacy collections. The cross-version drift check
 *  reads this to compare `derived` slugs only. */
export function routeProvenance(model: DocsModel): Map<string, ApiRouteProvenance> {
  return model.pages.provenance ?? new Map();
}

/**
 * Coordinate → wire shape (`operationShape`) for every operation page.
 * The version-fallback matcher pairs operations whose `operationId` changed
 * by this shape. Webhooks carry no path and are excluded.
 */
export function operationShapes(model: DocsModel): Map<string, string> {
  const shapes = new Map<string, string>();
  for (const coordinate of model.pages.pages) {
    const node = model.nodes.get(coordinate);
    if (!node || node.kind !== "operation") continue;
    const facts = node.facts as OperationFacts;
    const method = protocolString(facts.protocol, "method");
    const path = protocolString(facts.protocol, "path");
    const webhook = protocolString(facts.protocol, "webhook");
    if (!method || !path || webhook) continue;
    shapes.set(coordinate, operationShape(method, path));
  }
  return shapes;
}

/** Each operation's path, as the spec writes it. */
export function operationPaths(model: DocsModel): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const coordinate of model.pages.pages) {
    const node = model.nodes.get(coordinate);
    if (node?.kind !== "operation") continue;
    const path = protocolString((node.facts as OperationFacts).protocol, "path");
    if (path) paths[coordinate] = path;
  }
  return paths;
}

export function pageSlugs(
  model: DocsModel,
): Array<{ coordinate: string; slug: string }> {
  return [...model.pages.pages].map((coordinate) => ({
    coordinate,
    slug: model.pages.slugs.get(coordinate) ?? "",
  }));
}

/** One linear pass yielding each page's routing slug plus its display title and
 * description — enough for the loader to seed the agent index without carrying
 * the model across the content-sync → render phase boundary. Title/description
 * are byte-identical to what `projectPageProps` would emit for the page. */
export function indexPages(model: DocsModel): ApiPageIndexEntry[] {
  return [...model.pages.pages].map((coordinate) => {
    const node = model.nodes.get(coordinate);
    return {
      coordinate,
      slug: model.pages.slugs.get(coordinate) ?? "",
      title: node ? labelFor(node) : coordinate,
      description: node ? descriptionOf(node) : undefined,
    };
  });
}

function walkFieldCitations(
  field: ApiFieldView,
  slug: string,
  seen: Set<string>,
  out: Array<{ coordinate: string; slug: string; anchor: string }>,
): void {
  if (!field.anchor) return;
  if (!seen.has(field.coordinate)) {
    seen.add(field.coordinate);
    out.push({ coordinate: field.coordinate, slug, anchor: field.anchor });
  }
  // A field renders its children, then its union's options.
  for (const child of field.children) walkFieldCitations(child, slug, seen, out);
  if (field.union) for (const child of branchFields(field.union)) walkFieldCitations(child, slug, seen, out);
}

/** The fields a union's options render: mapped options first, as the explorer
 *  lists them, then each option's own fields and its nested union's. */
function branchFields(union: ApiUnionView): ApiFieldView[] {
  const options = [...(union.mapping ?? []).map((m) => m.variant), ...union.variants];
  return options.flatMap((v) => [...(v.fields ?? []), ...(v.union ? branchFields(v.union) : [])]);
}

/** The `ApiFieldView` roots a page renders. Mirrors `api-layout/ApiBody.astro`:
 *  each body renders its `fields`, then its union explorer. Only fields carrying an
 *  `anchor` are this page's, so no indexed coordinate is a dead fragment or
 *  another page's. */
function pageFieldRoots(page: ApiPageProps): ApiFieldView[] {
  const bodyRoots = (fields: ApiFieldView[], union: ApiUnionView | undefined) =>
    union ? [...fields, ...branchFields(union)] : fields;
  if (page.kind === "operation") {
    const roots: ApiFieldView[] = [...page.parameters.flatMap((g) => g.fields)];
    roots.push(...bodyRoots(page.body, page.bodyUnion));
    for (const b of page.additionalBodies ?? []) roots.push(...bodyRoots(b.fields, b.union));
    for (const r of page.responses) {
      roots.push(...(r.headers ?? []));
      roots.push(...bodyRoots(r.fields, r.bodyUnion));
      for (const m of r.additionalMedia ?? []) roots.push(...bodyRoots(m.fields, m.union));
    }
    return roots;
  }
  if (page.kind === "schema") return [...page.fields, ...(page.union ? branchFields(page.union) : [])];
  return [];
}

/**
 * Every field coordinate that resolves to a rendered in-page anchor, as
 * `{ coordinate, slug, anchor }` — the citation index turns each into
 * `<pageUrl>#<anchor>`. Derived by projecting each page and walking only the
 * `ApiFieldView` lists the renderer emits AND the page canonically owns, so a
 * citation can never point at a dead fragment or at the wrong page. One
 * `ModelView` is shared across the projection (O(nodes) once). Coordinates are
 * globally unique; the `seen` set is a defensive guard. */
export function fieldCitations(
  model: DocsModel,
): Array<{ coordinate: string; slug: string; anchor: string }> {
  const out: Array<{ coordinate: string; slug: string; anchor: string }> = [];
  const seen = new Set<string>();
  const view = viewOf(model);
  for (const pageCoord of model.pages.pages) {
    const slug = model.pages.slugs.get(pageCoord) ?? "";
    for (const root of pageFieldRoots(projectPageWithView(view, pageCoord))) {
      walkFieldCitations(root, slug, seen, out);
    }
  }
  return out;
}

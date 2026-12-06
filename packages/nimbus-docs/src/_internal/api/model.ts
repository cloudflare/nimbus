/**
 * The spine model: the persisted docs model every API output consumes.
 *
 * One producer (the protocol front-end), one shared model, five consumers
 * (HTML, Markdown, JSON, search index, changelog). Facts are written
 * only at parse/diff time by the front-end; annotations are written only by the
 * spine from verified overlay patches. The two shapes are deliberately separate
 * so a renderer cannot merge a type override into facts.
 *
 * Optional mechanisms are represented in the shared shape even when a producer
 * does not populate them.
 */

import type { RequestPlan, TryItSource } from "../try-it/plan.js";

/**
 * Identity in the docs. Opaque to the spine, minted by the front-end. The
 * dotted display form (`create.amount`) is the key; the JSON Pointer into the
 * spec lives on `Node.source` as provenance, never identity.
 */
export type Coordinate = string;

export type NodeKind =
  | "api"
  | "section"
  | "operation"
  | "parameter"
  | "field"
  | "variant"
  | "schema"
  | "response"
  | "requestBody"
  | "responseMedia"
  | "errorCode"
  | "change";

export interface Node {
  id: Coordinate;
  kind: NodeKind;
  /** Parent chain → breadcrumbs, scoping, llms.txt sections. */
  parent: Coordinate | null;
  /** RFC 6901 JSON Pointer into the spec — provenance, never identity. */
  source: string | null;
  /** Written only at parse/diff time, by the front-end. */
  facts: Facts;
  /** Written only by the spine, from verified overlay patches. */
  annotations: Annotations;
}

export interface Annotations {
  /** Markdown. */
  description?: string;
  /** Authored extras — generated representations label them "authored". */
  examples?: Example[];
  /** The escape valve: one mechanism with per-field entries. */
  overrides?: AuditedOverride[];
}

export interface AuditedOverride {
  /** Which fact is being overridden. */
  field: string;
  value: unknown;
  /** Required — surfaced in the build log. */
  reason: string;
  /** Required — lives in git history, reviewable. */
  approvedBy: string;
}

export interface Example {
  label?: string;
  value: unknown;
}

/**
 * Facts are a discriminated union keyed on `Node.kind`. The spine's machinery
 * treats facts as opaque JSON; only kind-specific rendering components interpret
 * them.
 */
export type Facts =
  | ApiFacts
  | SectionFacts
  | OperationFacts
  | ParameterFacts
  | FieldFacts
  | VariantFacts
  | SchemaFacts
  | ResponseFacts
  | RequestBodyFacts
  | ResponseMediaFacts
  | ErrorCodeFacts
  | ChangeFacts;

export interface ApiFacts {
  kind: "api";
  title?: string;
  description?: string;
  version?: string;
  /** Base server URL(s) from the spec, rendered on the collection overview. */
  servers: string[];
  /** Spec `components.securitySchemes`, keyed by name — enriches operation auth. */
  securitySchemes?: Record<string, SecuritySchemeFacts>;
}

/** A spec security scheme, carried so the view-model can state header names etc. */
export interface SecuritySchemeFacts {
  type?: string;
  in?: "header" | "query" | "cookie";
  /** apiKey parameter name (the header/query/cookie key). */
  name?: string;
  /** http scheme, e.g. `bearer` / `basic`. */
  scheme?: string;
  bearerFormat?: string;
}

export interface SectionFacts {
  kind: "section";
  /** Tag summary (OAS 3.2 parent/kind hierarchy). */
  name: string;
  /** Reader-facing label from the tag's `x-displayName`, when it differs from `name`. */
  displayName?: string;
  description?: string;
  /** Its position in `x-tagGroups`, when it names a tag group. */
  group?: number;
}

export interface AuthRequirement {
  /** Security scheme name from the spec. */
  scheme: string;
  /** OAuth2 / OIDC scopes, when declared. */
  scopes: string[];
}

export interface OperationFacts {
  kind: "operation";
  summary?: string;
  description?: string;
  deprecated?: boolean;
  /**
   * Security as OpenAPI declares it: OR-of-AND. Outer = requirement alternatives
   * (OR); inner = schemes required together (AND). `[]` → none required.
   */
  auth: AuthRequirement[][];
  /** Parameter/field children. */
  request: Coordinate[];
  /**
   * The request body's union shape, present when the body schema itself is a
   * top-level `oneOf`/`anyOf` (no object properties to mint fields from) — e.g.
   * a discriminated body. Without it the union collapses to an empty body.
   */
  bodyUnion?: UnionShape;
  /** The primary request body's type, when it isn't an object. */
  bodyScalar?: ScalarShape;
  /** The primary request body's media type, when the operation has a body — so
   *  the renderer labels it correctly instead of assuming JSON. */
  bodyMediaType?: string;
  /** `requestBody.required`, when the spec states it. Shared by every media
   *  type, so it lives here beside the primary body rather than per media node. */
  bodyRequired?: boolean;
  /** `requestBody.description`, when authored. Shared by every media type. */
  bodyDescription?: string;
  /** Response children, all statuses. */
  responses: Coordinate[];
  /** Minimal valid request — computed, can't lie. */
  example?: DerivedExample;
  /** Authored named examples for the primary request media type. */
  requestExamples?: NamedRequestExample[];
  /** Per-language; `x-codeSamples` from the spec always win. */
  samples: CodeSample[];
  /**
   * The effective server base URL (first declared server), so the header can
   * show the full request URL. Absent when the spec declares no servers, or for
   * webhooks (which are delivered, not called against a base URL).
   */
  server?: string;
  /** e.g. `{ method, path }` — rendered by components, never keyed on. */
  protocol: Record<string, unknown>;
  /** The configured `x-*` fields the operation declares, values unchanged. */
  extensions?: Record<string, unknown>;
  /** Try it's request plan, when the API has try-it on, and the file it's staged as. Never put on the page. */
  tryIt?: { plan: RequestPlan; file: string };
}

export type ParameterLocation = "path" | "query" | "header" | "cookie";

export interface FieldFacts {
  kind: "field";
  /** The property or parameter name, set only when it contains a dot: the
   *  coordinate's last segment is the name otherwise (`name.exact`, not `exact`). */
  name?: string;
  type: string;
  required: boolean;
  description?: string;
  deprecated?: boolean;
  nullable?: boolean;
  constraints?: Constraints;
  default?: unknown;
  enum?: unknown[];
  example?: unknown;
  /**
   * The field's union shape, present when the field (or an array field's items)
   * is a `oneOf`/`anyOf`. Mirrors `SchemaFacts.union` so a body/param union
   * renders its variants inline instead of collapsing to a bare `one of` label.
   */
  union?: UnionShape;
  /**
   * The value type of a typed map (`map<T>`) when `T` is a named component
   * schema — so `map<object>` becomes `map<Name>` and the inner links to its
   * page. Absent for a scalar-valued map (`map<string>`) or a free-form object.
   */
  typeRef?: VariantRef;
  /** `typeRef` names the whole field: a `$ref` to a named array schema. */
  namedArray?: boolean;
  /** The configured `x-*` fields the field declares, values unchanged. */
  extensions?: Record<string, unknown>;
}

/**
 * One branch of a union. `coordinate` is set when the branch resolves to a
 * named component schema (so a consumer can link to its page) or to an inline
 * branch minted in place as a `variant` node (`<base>.<1-based position>`); an
 * inline scalar branch carries only its `label` (a type name).
 */
export interface VariantRef {
  /** The component schema's key for a named branch; a type label for an inline one. */
  label: string;
  /** The component schema's key, present only for a named branch. */
  name?: string;
  /** The branch's `title` (a component's, or an inline branch's own). */
  title?: string;
  coordinate?: Coordinate;
  /** An inline scalar branch's literals and description. */
  enum?: unknown[];
  description?: string;
}

export interface UnionShape {
  kind: "oneOf" | "anyOf";
  variants: VariantRef[];
  /** The discriminator property name, when the spec declares one. */
  discriminator?: string;
  /** Which discriminator value selects which variant, when a mapping exists. */
  mapping?: DiscriminatorMapEntry[];
}

export interface DiscriminatorMapEntry {
  value: string;
  variant: VariantRef;
}

/** An inline union branch with structure of its own — properties or a nested
 *  union — minted where it is declared so the branch can open in place. */
export interface VariantFacts extends Omit<FieldFacts, "kind"> {
  kind: "variant";
}

export interface ParameterFacts extends Omit<FieldFacts, "kind"> {
  kind: "parameter";
  location: ParameterLocation;
}

export interface Constraints {
  format?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  [key: string]: unknown;
}

export interface BoundedProjection {
  /** Field coordinates rendered inline on this schema. Inline-field bounding is
   *  applied at projection time (`FIELD_INLINE_CEILING` in view-model.ts), so the
   *  bound is not re-carried here. */
  fields: Coordinate[];
}

export interface SchemaFacts {
  kind: "schema";
  name: string;
  description?: string;
  projection: BoundedProjection;
  /**
   * The schema's own leaf shape, present only when the schema is a scalar,
   * enum, or array-of-scalar — i.e. it has no object properties to hang a
   * `FieldFacts` on. Without this a `string` enum or a constrained scalar
   * schema would render as an empty page ("no fields documented").
   */
  scalar?: ScalarShape;
  /**
   * The schema's union shape, present only when it is a top-level `oneOf`/
   * `anyOf` with no object properties. Mutually exclusive with `scalar`.
   */
  union?: UnionShape;
}

export interface ScalarShape {
  type: string;
  enum?: unknown[];
  constraints?: Constraints;
  default?: unknown;
  example?: unknown;
  nullable?: boolean;
}

export interface ResponseHeaderFacts extends ScalarShape {
  name: string;
  required: boolean;
  deprecated?: boolean;
  description?: string;
}

export interface ResponseFacts {
  kind: "response";
  status: string;
  headers?: ResponseHeaderFacts[];
  schema?: Coordinate;
  /** Derived response example for this status — authored `example`/`examples`
   *  win, else sampler synthesis with write-only fields hidden. Symmetric with
   *  `OperationFacts.example` (the request side). */
  example?: DerivedExample;
  description?: string;
  /**
   * The response body's union shape, present when the schema is itself a
   * top-level `oneOf`/`anyOf` — symmetric with `OperationFacts.bodyUnion`, so a
   * union response renders its variants instead of an empty body section.
   */
  union?: UnionShape;
  /** A body that isn't an object (`text/plain`, a binary file): its type. */
  scalar?: ScalarShape;
  /** The primary media type, when the response declares content. Chosen by the
   *  same precedence as the request body's (`orderedMediaEntries`). */
  mediaType?: string;
}

/**
 * A non-primary request-body media type (e.g. a `multipart/form-data` variant
 * beside the primary JSON body). Its fields are child `field` nodes, exactly as
 * a response's are — so the whole field→view→citation pipeline is reused. The
 * primary media type is not one of these; it stays on `OperationFacts`.
 */
export interface RequestBodyFacts {
  kind: "requestBody";
  mediaType: string;
  example?: DerivedExample;
  union?: UnionShape;
  /** A body that isn't an object (`text/plain`, a binary file): its type. */
  scalar?: ScalarShape;
}

/**
 * A non-primary response media type (e.g. `text/csv` beside the primary JSON
 * body), a child of its `response` node. The response counterpart of
 * `RequestBodyFacts`: its fields are child `field` nodes, so the same
 * field→view→citation pipeline applies.
 */
export interface ResponseMediaFacts {
  kind: "responseMedia";
  mediaType: string;
  example?: DerivedExample;
  union?: UnionShape;
  /** A body that isn't an object (`text/plain`, a binary file): its type. */
  scalar?: ScalarShape;
}

export interface ErrorCodeFacts {
  kind: "errorCode";
  code: string;
  status?: string;
  description?: string;
}

export interface ChangeFacts {
  kind: "change";
  /** Front-end-minted; becomes the change node's id for machine diffs. */
  fingerprint: string;
  severity: "breaking" | "warning" | "info";
  changeKind: string;
  touches: Coordinate[];
  text: string;
}

export interface DerivedExample {
  /** Media type the example is for — the primary media type. */
  mediaType: string;
  value: unknown;
}

export interface NamedRequestExample extends DerivedExample {
  id: string;
  label: string;
  description?: string;
}

export interface CodeSample {
  /** Unique within the operation: the language for its first sample, then
   *  `<lang>-2`, `<lang>-3`, … for further samples in the same language. */
  id: string;
  /** `curl`, `typescript`, `python`, …: the syntax, not the sample's identity. */
  lang: string;
  label: string;
  source: string;
}

/**
 * How an operation's routing slug was decided under a `resource-action-v1` route policy:
 * an explicit `operations` override, unambiguous derivation, or the normalized
 * coordinate fallback. Absent for legacy (no-policy) collections and for
 * non-operation pages. Cross-version drift compares only `derived` slugs.
 *
 * Mirrors the view-surface `ApiRouteProvenance` (`./api-view-types`) by value.
 * The IR root stays a pure leaf (no imports), so the seam projects through the
 * view type rather than re-exporting this one — keep the two literals in sync.
 */
export type RouteProvenance = "override" | "extension" | "derived" | "fallback";

/** Which nodes are pages, and their slugs. */
export interface PageGraph {
  /** Coordinate → site-relative slug (without the collection prefix). */
  slugs: Map<Coordinate, string>;
  /** Coordinates that render as their own page. */
  pages: Set<Coordinate>;
  /**
   * Coordinate → route provenance, recorded only for operation pages routed
   * through a `resource-action-v1` policy. Empty for legacy collections. Consumed by the
   * cross-version drift check, which compares `derived` slugs only.
   */
  provenance?: Map<Coordinate, RouteProvenance>;
}

export interface NavNode {
  coordinate: Coordinate;
  label: string;
  kind: NodeKind;
  children: NavNode[];
}

/** From the protocol — e.g. the OAS 3.2 tag hierarchy. */
export interface NavTree {
  roots: NavNode[];
}

export interface DocsModel {
  /** The collection name — this model's namespace. */
  collection: string;
  /**
   * Base URL this model's pages mount under. Defaults to `/<collection>` when
   * absent (the unversioned case). A version family sets it explicitly so the
   * default version keeps `/<collection>` and others nest at
   * `/<collection>/<version>`. Never carries the version in the coordinate
   * namespace — coordinates stay identical across versions so pages link by
   * shared coordinate.
   */
  mountPath?: string;
  /**
   * Public URL base when it differs from `mountPath` (query-mode versions
   * share the version-free family base while their stores stay versioned).
   */
  urlBasePath?: string;
  /** Query string every same-version page link carries (query mode, non-default). */
  urlQuery?: string;
  /** Try it, when on: how this API's requests may travel. */
  tryIt?: TryItSource;
  nodes: Map<Coordinate, Node>;
  pages: PageGraph;
  nav: NavTree;
}

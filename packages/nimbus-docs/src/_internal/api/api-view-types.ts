/**
 * The frozen view-model contract — the seam between the spine IR and the user's
 * copied `registry:ui` slugs. `apiSchemaVersion` is 1; every change is additive.
 * The projection that produces these shapes lives in `view-model.ts`.
 */

import type { TryItInfo, TryItSource } from "../try-it/plan.js";
import type { RoutePolicy } from "./route-policy.js";
import type { ApiExtensionValues, ApiJsonValue, ApiSamples, PrevNext } from "../../types.js";

export const apiSchemaVersion = 1;

export type JsonValue = ApiJsonValue;

export type ApiNodeKind = "api" | "section" | "operation" | "schema";

/** How an operation page's `resource-action-v1` slug was resolved: a config `override`, the
 *  operation's own `x-nimbus-route` (`extension`), a method+path `derived` slug, or a `fallback` to the operation coordinate. This
 *  is the view-surface home of the union; the spine's `RouteProvenance` aliases
 *  it so the type never originates in the IR when it crosses the `./api` seam. */
export type ApiRouteProvenance = "override" | "extension" | "derived" | "fallback";

export interface SpecSource {
  collection: string;
  spec: string | Record<string, JsonValue>;
  label?: string;
  /** The project-relative file the spec was read from, for diagnostics. */
  path?: string;
  /** Base URL for this model's pages. Defaults to `/<collection>` when absent. */
  mountPath?: string;
  /**
   * Public URL base, when it differs from `mountPath`: a query-mode version
   * mounts its store at `mountPath` but its pages live at the version-free
   * family base.
   */
  urlBasePath?: string;
  /** Query string every same-version page link carries (query mode, non-default). */
  urlQuery?: string;
  /** Fail the build on an operation missing a usable `operationId`. Default false. */
  requireOperationId?: boolean;
  /** Publish a page per `components/schemas` entry. Default false. */
  schemaPages?: boolean;
  /** Route convention for this model's pages. Absent = legacy operationId URLs. */
  routes?: RoutePolicy;
  /** Code sample policy. Absent = authored `x-codeSamples` replace generated ones. */
  samples?: ApiSamples;
  /** `x-*` extension names whose values are copied onto pages. */
  extensions?: readonly string[];
  /** Try it: the plan's identity and how requests may travel. Absent: off. */
  tryIt?: TryItSource;
}

declare const ApiModelBrand: unique symbol;
export interface ApiModel {
  readonly [ApiModelBrand]: true;
}

export interface ApiRef {
  label: string;
  href: string;
  anchor?: string;
}

export interface ApiConstraint {
  format?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface ApiTypeShape {
  kind: "array" | "map";
  inner: string;
}

export interface ApiFieldView {
  coordinate: string;
  name: string;
  type: string;
  typeShape?: ApiTypeShape;
  typeRef?: ApiRef;
  /** The named schema a field is typed as, with or without a page: set for a
   *  field typed as a named union, and where the list stops at a repeat. The
   *  link, when there is one, is `typeRef`. */
  typeName?: string;
  /** `typeName` names the whole field, a named array schema, not its items:
   *  show it as `typeName (array)`, not `array<typeName>`. */
  namedArray?: boolean;
  typeRefs?: ApiRef[];
  required: boolean;
  deprecated?: boolean;
  nullable?: boolean;
  constraints?: ApiConstraint;
  default?: JsonValue;
  enum?: JsonValue[];
  example?: JsonValue;
  description?: string;
  descriptionHtml?: string;
  /** Present only on the page that owns the field: absent beneath a named
   *  branch's preview, whose content belongs to the schema's own page. */
  anchor?: string;
  children: ApiFieldView[];
  childCount: number;
  truncated: boolean;
  link?: ApiRef;
  /** The field's union shape, when it is a `oneOf`/`anyOf` (or an array of one). */
  union?: ApiUnionView;
  /** The listed `x-*` fields this field declares (`api[].extensions`). */
  extensions?: ApiExtensionValues;
}

export interface ApiBreadcrumb {
  label: string;
  href: string;
}

export interface ApiPageBase {
  apiSchemaVersion: number;
  collection: string;
  coordinate: string;
  href: string;
  /** The page's clean-Markdown URL, absent when the page has no per-page
   *  Markdown affordance (a non-default query-mode version). */
  markdownHref?: string;
  tokenCount?: number;
  title: string;
  description?: string;
  descriptionHtml?: string;
  deprecated?: boolean;
  deprecation?: { successor?: ApiRef; migrationHref?: string };
  breadcrumbs: ApiBreadcrumb[];
}

export interface ApiParamGroup {
  location: "path" | "query" | "header" | "cookie";
  label: string;
  anchor: string;
  fields: ApiFieldView[];
  /** Set only when the field list hit `FIELD_INLINE_CEILING`; `total` is the
   *  true count so a renderer can note how many were omitted. Never fires on the
   *  measured documentation set — a safety net for a pathological spec. */
  truncated?: { total: number };
}

export interface ApiAuthView {
  scheme: string;
  type?: string;
  in?: "header" | "query" | "cookie";
  headerName?: string;
  bearerFormat?: string;
  /** The HTTP authentication scheme, lowercased (`bearer`, `basic`, …). Set only
   *  for `type: "http"`. */
  httpScheme?: string;
  scopes: string[];
  label?: string;
  description?: string;
  descriptionHtml?: string;
}

export interface ApiResponseView {
  coordinate: string;
  status: string;
  statusClass?: "info" | "success" | "redirect" | "client-error" | "server-error";
  description?: string;
  descriptionHtml?: string;
  anchor: string;
  headers?: ApiFieldView[];
  fields: ApiFieldView[];
  /** Set only when `fields` hit `FIELD_INLINE_CEILING` (see `ApiParamGroup`). */
  truncated?: { total: number };
  /** The response body's union shape, when it is a top-level `oneOf`/`anyOf`. */
  bodyUnion?: ApiUnionView;
  /** The body's type, when it isn't an object (`text/plain`, a binary file). */
  scalar?: ApiScalarView;
  /** Derived example response body for this status. Symmetric with the request
   *  `ApiOperationPage.example`; present when the engine could resolve one. */
  example?: ApiExampleView;
  /** The primary response media type (the one `fields`/`bodyUnion`/`example`
   *  describe). Present when the response declares content. */
  mediaType?: string;
  /** Response bodies for media types BEYOND the primary (e.g. `text/csv` beside
   *  JSON), mirroring `ApiOperationPage.additionalBodies`. Each renders its own
   *  field list/example; the fields are citable under
   *  `<op>.response.<status>.<mediaToken>.…`. Absent for a single-media response. */
  additionalMedia?: ApiResponseMediaView[];
}

export interface ApiOperationPage extends ApiPageBase {
  kind: "operation";
  method: string;
  path: string;
  /** Effective server base URL (trailing slash trimmed), so the header can show
   *  the full request URL. Absent when the spec declares no servers. */
  server?: string;
  isWebhook?: boolean;
  auth: ApiAuthView[][];
  parameters: ApiParamGroup[];
  body: ApiFieldView[];
  /** Set only when `body` hit `FIELD_INLINE_CEILING` (see `ApiParamGroup`). */
  bodyTruncated?: { total: number };
  /** The body's union shape, when the request body is a top-level `oneOf`/`anyOf`. */
  bodyUnion?: ApiUnionView;
  /** The primary request body's type, when it isn't an object. */
  bodyScalar?: ApiScalarView;
  /** The primary request body's media type, so the renderer labels it correctly
   *  instead of assuming JSON. Present when the operation has a request body. */
  bodyMediaType?: string;
  /** `requestBody.required`, shared by every media type. Absent when the spec
   *  does not state it (OpenAPI then defaults to optional). */
  bodyRequired?: boolean;
  /** `requestBody.description` (CommonMark), shared by every media type.
   *  Absent when not authored. */
  bodyDescription?: string;
  /** `bodyDescription` rendered to HTML, like every other `descriptionHtml`. */
  bodyDescriptionHtml?: string;
  /** Request bodies for media types BEYOND the primary (e.g. a `multipart/form-data`
   *  variant beside JSON). Each renders its own field list/example; the fields are
   *  fully citable under their own coordinates. Absent for a single-media body. */
  additionalBodies?: ApiRequestBodyView[];
  responses: ApiResponseView[];
  /** Derived minimal request body, for the request example display. */
  example?: ApiExampleView;
  /** Authored named examples for the primary request media type. */
  requestExamples?: ApiRequestExampleView[];
  /** Per-language request samples; `x-codeSamples` from the spec win. */
  samples: ApiCodeSampleView[];
  /** The listed `x-*` fields this operation declares (`api[].extensions`). */
  extensions?: ApiExtensionValues;
  /** Try it, when the API has it on: the plan to load on click and how it can travel. */
  tryIt?: TryItInfo;
}

export interface ApiExampleView {
  mediaType: string;
  value: JsonValue;
  highlightedHtml?: string;
}

export interface ApiRequestExampleView extends ApiExampleView {
  id: string;
  label: string;
  description?: string;
  /** Generated samples for this request body, as source without `highlightedHtml`. Absent for webhooks. */
  samples?: ApiCodeSampleView[];
}

export interface ApiRequestBodyView {
  mediaType: string;
  anchor: string;
  fields: ApiFieldView[];
  /** Set only when `fields` hit `FIELD_INLINE_CEILING` (see `ApiParamGroup`). */
  truncated?: { total: number };
  /** The body's union shape, when this media type is a top-level `oneOf`/`anyOf`. */
  union?: ApiUnionView;
  /** The body's type, when it isn't an object (`text/plain`, a binary file). */
  scalar?: ApiScalarView;
  /** Derived example for this media type, when the engine could resolve one. */
  example?: ApiExampleView;
}

/** A non-primary response media type — the response counterpart of
 *  `ApiRequestBodyView`, with the same shape. */
export interface ApiResponseMediaView {
  mediaType: string;
  anchor: string;
  fields: ApiFieldView[];
  /** Set only when `fields` hit `FIELD_INLINE_CEILING` (see `ApiParamGroup`). */
  truncated?: { total: number };
  /** The body's union shape, when this media type is a top-level `oneOf`/`anyOf`. */
  union?: ApiUnionView;
  /** The body's type, when it isn't an object (`text/plain`, a binary file). */
  scalar?: ApiScalarView;
  /** Derived example for this media type, when the engine could resolve one. */
  example?: ApiExampleView;
}

export interface ApiCodeSampleView {
  /** Unique within this list of samples; key panels and picker options by this. The
   *  first sample in a language uses the language itself (`python`), so a
   *  saved or linked language choice still matches; further samples in the
   *  same language are `python-2`, `python-3`, and so on. */
  id: string;
  /** Syntax for highlighting and Markdown fences. Several samples may share it. */
  lang: string;
  label: string;
  source: string;
  highlightedHtml?: string;
}

export interface ApiScalarView {
  type: string;
  enum?: JsonValue[];
  constraints?: ApiConstraint;
  default?: JsonValue;
  example?: JsonValue;
  nullable?: boolean;
}

export interface ApiSchemaPage extends ApiPageBase {
  kind: "schema";
  fields: ApiFieldView[];
  /** Set only when `fields` hit `FIELD_INLINE_CEILING` (see `ApiParamGroup`). */
  truncated?: { total: number };
  /** The schema's own leaf shape when it is a scalar/enum/array (no fields). */
  scalar?: ApiScalarView;
  /** The schema's union shape when it is a top-level `oneOf`/`anyOf`. */
  union?: ApiUnionView;
}

/** One branch of a union. `href` is present only when the branch resolves to a
 *  named component schema page. */
export interface ApiVariant {
  /** The component schema's key for a named branch; a type label for an inline one. */
  label: string;
  /** The component schema's key, present only for a named branch. */
  name?: string;
  /** The branch's `title` (a component's, or an inline branch's own); a
   *  component shows `title ?? label` to read the spec's own name for it. */
  title?: string;
  href?: string;
  /** An inline scalar branch's literals, as a scalar property's `enum`. */
  enum?: JsonValue[];
  /** An inline scalar branch's description. */
  description?: string;
  descriptionHtml?: string;
  /**
   * The variant's own properties, inlined so a field union renders an in-place
   * explorer instead of only a link. Present for an inline object branch
   * wherever it appears, and for a named schema's when the union is projected
   * with inline fields; a schema page's named branches link out instead.
   * Absent when the variant carries `union`.
   */
  fields?: ApiFieldView[];
  fieldsTruncated?: { total: number };
  /** The variant's own union, when the branch is itself a `oneOf`/`anyOf`.
   *  Inline branches nest as deep as the spec goes; a named union opens one
   *  level on an operation page, and a branch already on the path stays a label. */
  union?: ApiUnionView;
}

export interface ApiUnionView {
  kind: "oneOf" | "anyOf";
  variants: ApiVariant[];
  discriminator?: string;
  mapping?: ApiDiscriminatorEntry[];
}

export interface ApiDiscriminatorEntry {
  value: string;
  variant: ApiVariant;
}

/** An operation in a list: its link, plus what a row shows without opening it. */
export interface ApiOperationRef extends ApiRef {
  /** The HTTP method, as on the operation page (`GET`, …). */
  method: string;
  /** The path, or a webhook's name. */
  path: string;
  /** Present on section pages; the API home's index leaves it out to stay small. */
  description?: string;
  deprecated?: boolean;
  /** A webhook: `path` is its name, and it is delivered rather than called. */
  webhook?: boolean;
}

export interface ApiSectionPage extends ApiPageBase {
  kind: "section";
  operations: ApiOperationRef[];
  /** Subsections that have pages, in navigation order. Absent when none. A
   *  subsection without a page is replaced by its own subsections. */
  sections?: ApiRef[];
}

export interface ApiRootPage extends ApiPageBase {
  kind: "api";
  version?: string;
  servers: string[];
  /** Top-level sections that have pages. An `x-tagGroups` category has no page,
   *  so its member sections are listed in its place. */
  sections: ApiRef[];
  /** Every operation and webhook of this version, each exactly once, in reading
   *  order. Split it into pages with `chunkApiIndex`. */
  index: ApiRootIndex;
}

/** The API home's list: tag groups, then untagged operations, then webhooks. */
export interface ApiRootIndex {
  /** In `x-tagGroups` order. Sections in no group come last, in a group whose
   *  `label` is `null`; without `x-tagGroups` that is the only group. */
  groups: ApiIndexGroup[];
  /** Operations with no tag, which belong to the API root. */
  operations: ApiOperationRef[];
  webhooks: ApiOperationRef[];
}

export interface ApiIndexGroup {
  /** `null` for the sections in no group. */
  label: string | null;
  /** A fragment id for the group's heading. */
  anchor: string;
  /** Present when the group's name is also a tag with a page. */
  ref?: ApiRef;
  sections: ApiIndexSection[];
  /** Operations tagged with the group itself. */
  operations: ApiOperationRef[];
}

export interface ApiIndexSection {
  ref: ApiRef;
  /** A fragment id for the section's heading. */
  anchor: string;
  description?: string;
  operations: ApiOperationRef[];
  /** Subsections, in navigation order. */
  sections: ApiIndexSection[];
}

export type ApiPageProps =
  | ApiOperationPage
  | ApiSchemaPage
  | ApiSectionPage
  | ApiRootPage;

export interface ApiNavItem {
  coordinate: string;
  label: string;
  kind: ApiNodeKind;
  /** Absent for nav-only grouping nodes — an `x-tagGroups` category has no page
   *  of its own, so its row is a disclosure header, not a link. */
  href?: string;
  method?: string;
  deprecated?: boolean;
  active?: boolean;
  expanded?: boolean;
  /** A collapsed group whose children are not in this page (`sidebar:
   *  "on-demand"`). `children` is then empty. */
  deferred?: boolean;
  /** For a deferred group: the page whose sidebar lists its children — the
   *  group's own page, or the API overview for a group without one.
   *  Root-relative, without the site base, like `href`. */
  childrenHref?: string;
  children: ApiNavItem[];
}

export interface ApiNav {
  apiSchemaVersion: number;
  collection: string;
  items: ApiNavItem[];
  /** Under `sidebar: "on-demand"`: a JSON list of every page in this version
   *  (`title`, `method`, `path`, `ancestors`, `url`), for filtering pages the sidebar
   *  hasn't loaded. Root-relative, without the site base, like `href`. */
  listHref?: string;
  /** The pages before and after the current one in sidebar order, including
   *  pages a bounded sidebar doesn't list. Absent on a nav with no current page. */
  prevNext?: PrevNext;
}

export interface ApiPageIndexEntry {
  coordinate: string;
  slug: string;
  title: string;
  description?: string;
}

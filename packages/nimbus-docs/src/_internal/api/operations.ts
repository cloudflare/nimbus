import {
  apiCoordinate,
  bodyFieldCoordinate,
  bodyMediaCoordinate,
  bodyMediaFieldCoordinate,
  fallbackOperationCoordinate,
  isShadowingBodyProperty,
  leadingSegments,
  mediaTypeTokens,
  operationCoordinate,
  parameterCoordinate,
  parameterFieldCoordinate,
  RESERVED_ROUTE_SEGMENTS,
  responseCoordinate,
  responseFieldCoordinate,
  responseHeaderCoordinate,
  responseMediaCoordinate,
  responseMediaFieldCoordinate,
  routeIdentityFault,
  sectionCoordinate,
  tagRouteSegment,
} from "./coordinates.js";
import { buildRequestPlan, stagedPlan } from "./request-plan.js";
import { pointer, pointerAt } from "./pointer.js";
import { bodyScalarShape } from "./schemas.js";
import { resolveOperationRoute, routeSlugFault } from "./route-policy.js";
import {
  HTTP_METHODS,
  type HttpMethod,
  type OpenApiHeader,
  type OpenApiMediaType,
  type OpenApiOperation,
  type OpenApiParameter,
  type OpenApiSchema,
} from "./openapi-types.js";
import type {
  Coordinate,
  OperationFacts,
  ParameterFacts,
  ParameterLocation,
  RequestBodyFacts,
  ResponseFacts,
  ResponseMediaFacts,
} from "./model.js";
import { dedupeParameters, mediaExample, resolveAuth } from "./facts.js";
import {
  buildOperationSamples,
  sampleParamValues,
  resolveExampleValue,
  resolveNamedExampleValues,
} from "./samples.js";
import { addField, extensionValues, walkFields, warnFieldCeiling, type FieldRole } from "./field-walk.js";
import {
  asString,
  constraintsOf,
  foldAllOf,
  isPlainObject,
  itemsOf,
  orderedMediaEntries,
  parameterDeprecated,
  primaryMediaEntry,
  typeLabel,
} from "./schema-algebra.js";
import type { ParseContext } from "./parse-context.js";

export function parseOperations(ctx: ParseContext): void {
  const operations: [order: number, args: [HttpMethod, string, OpenApiOperation, OpenApiParameter[]]][] = [];
  for (const [path, item] of Object.entries(ctx.doc.paths ?? {})) {
    if (item === null || typeof item !== "object") continue;
    if (ORDER in item) warnOrderPlace(ctx, pointer("paths", path, ORDER));
    const sharedParams = Array.isArray(item.parameters) ? item.parameters : [];
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (!op || typeof op !== "object") continue;
      const order: unknown = op[ORDER];
      if (ORDER in op && !(typeof order === "number" && Number.isFinite(order))) {
        ctx.registry.addWarning(
          `${ORDER} must be a number; ${shownValue(order)} is ignored`,
          undefined,
          pointer("paths", path, method, ORDER),
          "nimbus-extension",
        );
      }
      // Sections are minted in path order; the sort below never moves them.
      const tag = op.tags?.[0];
      if (typeof tag === "string") ctx.ensureSection(tag);
      operations.push([operationOrder(op), [method, path, op, sharedParams]]);
    }
  }
  // Mint order is list order everywhere; the sort is stable, so unordered
  // operations keep the spec's.
  operations.sort((a, b) => a[0] - b[0]);
  for (const [, args] of operations) addOperation(ctx, ...args);
}

const ORDER = "x-nimbus-order";
export const ROUTE_EXTENSION = "x-nimbus-route";

/** An ignored value as a warning shows it; never serializes an object, which
 *  a `$ref` can make circular. */
function shownValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return "an array";
  if (value !== null && typeof value === "object") return "an object";
  return String(value);
}

/** `x-nimbus-order` somewhere Nimbus doesn't read it. Checked where the parse
 *  already visits each place, so it costs no extra pass over the spec. */
export function warnOrderPlace(ctx: ParseContext, source: string): void {
  ctx.registry.addWarning(`${ORDER} is read on path operations only; ignored here`, undefined, source, "nimbus-extension");
}

function operationOrder(op: OpenApiOperation): number {
  const order = op["x-nimbus-order"];
  return typeof order === "number" && Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}

function addOperation(
  ctx: ParseContext,
  method: HttpMethod,
  path: string,
  op: OpenApiOperation,
  sharedParams: OpenApiParameter[],
): void {
  let opCoord: Coordinate;
  const sourceBase = pointer("paths", path, method);
  const operationId =
    typeof op.operationId === "string" && op.operationId ? op.operationId : undefined;
  if (operationId !== undefined) {
    opCoord = operationCoordinate(operationId);
    // Under a route policy the operationId is an opaque coordinate that no
    // longer routes, so it faces only the coordinate/citation constraints —
    // route-safety moves onto the resolved slug (see resolveSlug below). Legacy
    // keeps route-safety on the operationId, which is still its URL leaf.
    ctx.registry.register(opCoord, "operation", {
      source: sourceBase,
      isUserIdentity: true,
      skipRouteFault: ctx.routePolicy !== undefined,
    });
  } else {
    opCoord = fallbackOperationCoordinate(method, path);
    // `synthesized` marks it Nimbus-minted so a collision points at the fix. Route
    // safety is enforced below via `routeIdentityFault`, not `isUserIdentity`.
    ctx.registry.register(opCoord, "operation", { source: sourceBase, synthesized: true });
    const cause =
      op.operationId === undefined
        ? "has no operationId"
        : op.operationId === ""
          ? "has an empty operationId"
          : `has a non-string operationId (${typeof op.operationId})`;
    // A route-hostile path yields an unusable coordinate — fatal regardless of
    // `requireOperationId`. A usable path warns by default, or fails under strict.
    const routeFault = routeIdentityFault(opCoord);
    if (routeFault) {
      ctx.registry.addError(
        `Operation ${method.toUpperCase()} ${path} ${cause}, and its path-derived fallback ${routeFault}`,
        opCoord,
        sourceBase,
      );
    } else {
      const message =
        `Operation ${method.toUpperCase()} ${path} ${cause}. Falling back to the ` +
        `path-derived coordinate "${opCoord}", which is not stable across a path ` +
        `rename — add an operationId in the spec to pin a permanent URL and citation.`;
      if (ctx.requireOperationId) {
        ctx.registry.addError(message, opCoord, sourceBase, "missing-operation-id");
      } else {
        ctx.registry.addWarning(message, opCoord, sourceBase, "missing-operation-id");
      }
    }
  }

  const facts = assembleOperation(ctx, {
    coord: opCoord,
    op,
    sourceBase,
    protocol: { method: method.toUpperCase(), path },
    rawOp: ctx.resolver.rawOperation(path, method),
    rawSharedParams: ctx.resolver.rawPathParameters(path),
    sharedParams,
    sampleTarget: { method, path },
  });

  const tag = typeof op.tags?.[0] === "string" ? op.tags[0] : undefined;
  if (tag) ctx.ensureSection(tag);
  const parentSection = tag ? sectionCoordinate(tag) : apiCoordinate(ctx.collection);
  ctx.node(opCoord, "operation", parentSection, facts, sourceBase);

  resolveSlug(ctx, { method, path, operationId, opCoord, sourceBase, tag, op });
  ctx.attachToNav(tag, opCoord, asString(op.summary) ?? opCoord);
}

/**
 * Record the operation's page slug. Under a route policy the slug is
 * resolved by `override → derivation → normalized coordinate fallback`, then
 * route-safety and reserved-route checks run on that final slug (the
 * `operationId` faced neither). Legacy (no policy) keeps the exact
 * `tag ? tagRouteSegment/operationId : operationId` behavior, byte-for-byte.
 */
function resolveSlug(
  ctx: ParseContext,
  input: {
    method: HttpMethod;
    path: string;
    operationId: string | undefined;
    opCoord: Coordinate;
    sourceBase: string;
    tag: string | undefined;
    op: OpenApiOperation;
  },
): void {
  const { method, path, operationId, opCoord, sourceBase, tag, op } = input;
  const raw = (op as Record<string, unknown>)[ROUTE_EXTENSION];
  const extensionSource = `${sourceBase}/${ROUTE_EXTENSION}`;

  if (!ctx.routePolicy) {
    if (raw !== undefined) ctx.warnIgnoredRouteExtension(extensionSource);
    const slug = tag ? `${tagRouteSegment(tag)}/${opCoord}` : opCoord;
    ctx.page(opCoord, slug);
    return;
  }

  const label = `${method.toUpperCase()} ${path}`;
  const convention = ctx.routePolicy.convention;
  if (raw !== undefined && typeof raw !== "string") {
    ctx.registry.addError(
      `${ROUTE_EXTENSION} on ${label} must be a string slug, such as "pets/list"; got ${shownValue(raw)}.`,
      opCoord,
      extensionSource,
      "route-slug-invalid",
    );
    return;
  }
  const outcome = resolveOperationRoute(ctx.routePolicy, {
    method,
    path,
    operationId,
    coordinate: opCoord,
    ...(typeof raw === "string" ? { extension: raw } : {}),
  });

  if (outcome.kind === "fallback-empty") {
    // Even the coordinate normalizes away — nothing can name the page. Fatal;
    // skip page registration (the build fails on this error, so the partial
    // model is discarded before any consumer reads it).
    ctx.registry.addError(
      `Operation ${label} (coordinate "${opCoord}") has no unambiguous ${convention} route and its ` +
        `coordinate normalizes to an empty slug. Add an explicit route in \`routes.operations\` ` +
        `keyed by its operationId.`,
      opCoord,
      sourceBase,
      "route-fallback-empty",
    );
    return;
  }

  const slug = outcome.slug;
  if (outcome.kind === "override") {
    ctx.noteOverrideConsumed(operationId!);
  } else if (outcome.kind === "fallback") {
    ctx.registry.addWarning(
      `Operation ${label} (coordinate "${opCoord}") has no unambiguous ${convention} route; falling back ` +
        `to the normalized coordinate slug "${slug}". Add an explicit route in \`routes.operations\` ` +
        `to pin a stable URL.`,
      opCoord,
      sourceBase,
      "route-fallback",
    );
  }

  // Route-safety on the final resolved slug (§Implementation boundary step 5).
  // Derived/fallback slugs are kebab-safe by construction; an override was
  // validated at config time — this is the single enforcement point and a net.
  const fault = routeSlugFault(slug);
  const fromExtension = outcome.kind === "extension";
  if (fault) {
    ctx.registry.addError(
      `Operation ${label} resolves to route slug "${slug}", which ${fault}. ` +
        (fromExtension ? `Fix its \`${ROUTE_EXTENSION}\`.` : `Fix the \`routes.operations\` override.`),
      opCoord,
      fromExtension ? extensionSource : sourceBase,
      "route-slug-invalid",
    );
  } else if (RESERVED_ROUTE_SEGMENTS.has(slug.split("/")[0]!)) {
    const seg = slug.split("/")[0]!;
    ctx.registry.addError(
      `Operation ${label} resolves to route slug "${slug}", whose top-level segment "${seg}" is a ` +
        `reserved route ([${[...RESERVED_ROUTE_SEGMENTS].join(", ")}] and the API root). ` +
        (fromExtension
          ? `Change its \`${ROUTE_EXTENSION}\` so it stays distinct.`
          : `Add a \`routes.operations\` override so it stays distinct.`),
      opCoord,
      fromExtension ? extensionSource : sourceBase,
      "route-reserved-collision",
    );
  }

  ctx.recordRouteProvenance(opCoord, outcome.kind);
  ctx.page(opCoord, slug, outcome.kind);
}

/** An operation-shaped node to assemble: a real path operation or a webhook. */
export interface OperationSite {
  coord: Coordinate;
  op: OpenApiOperation;
  /** JSON-Pointer prefix for child sources, e.g. `#/paths/{path}/{method}`. */
  sourceBase: string;
  protocol: OperationFacts["protocol"];
  /** The raw (ref-preserving) operation, for recovering union branch names. */
  rawOp: Record<string, unknown> | undefined;
  /** Raw (ref-preserving) path-item-level shared parameters — a shared union
   *  parameter recovers its branch names from here, since they don't appear
   *  under the operation's own `parameters`. */
  rawSharedParams?: unknown[];
  sharedParams: OpenApiParameter[];
  /** Present for a real endpoint → synthesise a server URL + code samples.
   *  Absent for a webhook (delivered to the subscriber, never called), so no
   *  server and no `curl`; the body/response examples still resolve. */
  sampleTarget?: { method: HttpMethod; path: string };
}

/**
 * Mint an operation's parameters, body fields, and responses, and return its
 * `OperationFacts`. Shared by real path operations and webhooks — the caller
 * owns identity (coordinate registration), the parent/nav placement, and the
 * page. Property order is load-bearing: it is the serialised model's key order.
 */
export function assembleOperation(ctx: ParseContext, site: OperationSite): OperationFacts {
  const { coord, op, sourceBase, rawOp, sharedParams } = site;
  // A webhook's body is sent by the API, so it reads like a response: its
  // readOnly fields show and its writeOnly ones don't.
  const bodyRole: FieldRole = site.sampleTarget ? "request" : "response";
  const request: Coordinate[] = [];
  const responses: Coordinate[] = [];

  // Path-level parameters are shared; an operation-level parameter with the
  // same (name, location) OVERRIDES the shared one (OpenAPI §Path Item). Dedup
  // operation-wins so an override does not mint the coordinate twice.
  const allParams = dedupeParameters(sharedParams, op.parameters ?? []);
  for (const param of allParams) {
    request.push(addParameter(ctx, coord, param, parameterSource(sourceBase, param, op.parameters, sharedParams), rawOp, site.rawSharedParams));
  }

  // Every declared media type renders. The primary (deterministic precedence)
  // keeps the short-form coordinate (rule 1); each additional media type is a
  // child node under a token segment, so no documented field is ever dropped.
  const mediaEntries = orderedMediaEntries(op.requestBody?.content);
  const primaryEntry = mediaEntries[0];
  const bodySchema = primaryEntry?.media.schema;
  const rawBodySchema = ctx.resolver.rawContentSchema(rawOp?.requestBody);
  const bodyUnion = bodySchema
    ? ctx.resolver.unionPreferRaw(rawBodySchema, bodySchema, itemsOf(bodySchema), coord)
    : undefined;
  const bodyFieldPaths: string[] = [];
  if (bodySchema) {
    for (const c of addBodyFields(ctx, coord, bodySchema, sourceBase, bodyRole, rawBodySchema)) {
      request.push(c);
      bodyFieldPaths.push(c.slice(coord.length + 1));
    }
  }
  // An additional media token sits beside the primary body's fields, so it must
  // not reuse one of their names (a body property literally named `text-csv`).
  const bodyEntries = mediaEntries.slice(1);
  const bodyTokens = mediaTypeTokens(
    bodyEntries.map((e) => e.mediaType),
    leadingSegments(bodyFieldPaths),
  );
  bodyEntries.forEach((entry, i) => {
    addMediaBody(ctx, coord, entry, bodyTokens[i]!, sourceBase, bodyRole, rawOp?.requestBody);
  });

  for (const [status, response] of Object.entries(op.responses ?? {})) {
    const respCoord = responseCoordinate(coord, status);
    const respSource = pointerAt(sourceBase, "responses", status);
    ctx.registry.register(respCoord, "response", { source: respSource });
    // Every declared media type renders, as on the request side: the primary
    // (same deterministic precedence) keeps the response's own coordinates, and
    // each additional media type is a child node under a token segment.
    const respEntries = orderedMediaEntries(response.content);
    const respEntry = respEntries[0];
    const respSchema = respEntry?.media.schema;
    const rawResponse = isPlainObject(rawOp?.responses)
      ? (rawOp.responses as Record<string, unknown>)[status]
      : undefined;
    const rawRespSchema = ctx.resolver.rawContentSchema(rawResponse);
    const facts: ResponseFacts = {
      kind: "response",
      status,
      description: asString(response.description),
    };
    // Derived response example — authored `example`/`examples` win, else
    // sampler synthesis with WRITE-only fields hidden (the inverse of the
    // request). A `oneOf`/`anyOf` body is best-effort: the sampler picks one
    // branch; authored examples sidestep that. Symmetric with the request side.
    const respExample = resolveExampleValue(
      mediaExample(respEntry),
      "response",
      ctx.sampleTools,
    );
    if (respEntry && respExample !== undefined) {
      facts.example = { mediaType: respEntry.mediaType, value: respExample };
    }
    const respUnion = respSchema
      ? ctx.resolver.unionPreferRaw(rawRespSchema, respSchema, itemsOf(respSchema), responseFieldCoordinate(coord, status, ""))
      : undefined;
    if (respUnion) facts.union = respUnion;
    else if (respSchema) {
      const scalar = bodyScalarShape(respSchema);
      if (scalar) facts.scalar = scalar;
    }
    if (respEntry) facts.mediaType = respEntry.mediaType;
    ctx.node(respCoord, "response", coord, facts);
    responses.push(respCoord);
    for (const [name, header] of Object.entries(response.headers ?? {})) {
      // OpenAPI ignores a response header named Content-Type: the response's
      // `content` map already declares the media types.
      if (name.toLowerCase() === "content-type" || !header || typeof header !== "object") continue;
      addResponseHeader(ctx, { opCoord: coord, status, respCoord, respSource, rawResponse }, name, header);
    }
    const respFieldPaths: string[] = [];
    if (respSchema) {
      if (walkFields(ctx.resolver, respSchema, new Set(), (fieldPath, fieldSchema, required, _topLevelName, parentPath, rawField, kind, repeat) => {
        respFieldPaths.push(fieldPath);
        const fieldCoord = responseFieldCoordinate(coord, status, fieldPath);
        // A nested response field parents to its container field; a top-level
        // one parents to the response node, not the operation.
        const parent = parentPath
          ? responseFieldCoordinate(coord, status, parentPath)
          : respCoord;
        addField(ctx, fieldCoord, parent, fieldSchema, required, kind, respSource, rawField, repeat);
      }, rawRespSchema, "response")) warnFieldCeiling(ctx.registry, respCoord, respSource, `${status} response`);
    }
    const extraMedia = respEntries.slice(1);
    const extraTokens = mediaTypeTokens(
      extraMedia.map((e) => e.mediaType),
      leadingSegments(respFieldPaths),
    );
    extraMedia.forEach((entry, i) => {
      addResponseMedia(ctx, { opCoord: coord, status, respCoord, respSource }, entry, extraTokens[i]!, rawResponse);
    });
    // The first-class error catalogue (`errors.<code>`) is deliberately NOT
    // minted yet. Its identity is semantic (an error code from the spec's
    // error schema, e.g. `errors.card_declined`), not the HTTP status — and
    // coordinates can never be refactored, so it is designed from the error
    // schema in a later pass.
  }

  // A webhook is a request the API sends you, so the API's own top-level
  // security isn't what the receiver checks; only the webhook's own applies.
  const auth = resolveAuth(site.sampleTarget ? (op.security ?? ctx.doc.security) : op.security);
  const facts: OperationFacts = {
    kind: "operation",
    summary: asString(op.summary),
    description: asString(op.description),
    deprecated: op.deprecated,
    auth,
    request,
    responses,
    samples: [],
    protocol: site.protocol,
  };
  if (bodyUnion) facts.bodyUnion = bodyUnion;
  else if (bodySchema) {
    const scalar = bodyScalarShape(bodySchema);
    if (scalar) facts.bodyScalar = scalar;
  }
  if (primaryEntry) facts.bodyMediaType = primaryEntry.mediaType;
  // `required` and `description` belong to the Request Body Object itself, so
  // every media type shares them. Only what the spec states is carried.
  if (isPlainObject(op.requestBody)) {
    if (typeof op.requestBody.required === "boolean") facts.bodyRequired = op.requestBody.required;
    const bodyDescription = asString(op.requestBody.description);
    if (bodyDescription) facts.bodyDescription = bodyDescription;
  }
  if (site.sampleTarget && ctx.firstServer) facts.server = ctx.firstServer;

  // Resolve the request example ONCE (authored `example`/`examples` win, else
  // sampler synthesis with read-only fields hidden) so the rendered example and
  // the snippet body are the same value — an authored example is no longer
  // discarded by re-synthesizing from the schema. Authored examples resolve
  // without the sample tools; synthesis is tools-gated.
  const requestEntry = primaryMediaEntry(op.requestBody?.content);
  const requestExample = resolveExampleValue(
    mediaExample(requestEntry),
    bodyRole,
    ctx.sampleTools,
  );
  if (requestEntry && requestExample !== undefined) {
    facts.example = { mediaType: requestEntry.mediaType, value: requestExample };
  }
  if (requestEntry) {
    const requestExamples = resolveNamedExampleValues(
      mediaExample(requestEntry)?.examples,
    ).map((example) => ({ ...example, mediaType: requestEntry.mediaType }));
    if (requestExamples.length > 0) facts.requestExamples = requestExamples;
  }
  if (site.sampleTarget) {
    facts.samples = buildOperationSamples(ctx.sampleTools, {
      method: site.sampleTarget.method,
      path: site.sampleTarget.path,
      openapiVersion: ctx.doc.openapi,
      server: ctx.sampleServer,
      params: allParams,
      body: facts.example
        ? {
          mediaType: facts.example.mediaType,
          value: facts.example.value,
          ...(requestEntry?.media.schema ? { schema: requestEntry.media.schema } : {}),
          ...(requestEntry?.media.encoding ? { encoding: requestEntry.media.encoding } : {}),
        }
        : undefined,
      securitySchemes: ctx.doc.components?.securitySchemes,
      auth,
      xCodeSamples: op["x-codeSamples"] ?? op["x-code-samples"],
      generate: ctx.samples.generate,
      keepGenerated: ctx.samples.keepGenerated,
    });
  }
  if (site.sampleTarget && ctx.tryIt && op["x-nimbus-try-it"] !== false) {
    const pathItem = ctx.doc.paths?.[site.sampleTarget.path];
    facts.tryIt = stagedPlan(buildRequestPlan({
      id: {
        family: ctx.tryIt.family,
        ...(ctx.tryIt.version ? { version: ctx.tryIt.version } : {}),
        coordinate: coord,
      },
      send: {
        ...ctx.tryIt.limits,
        credentials: ctx.tryIt.credentials,
        servers: ctx.tryIt.servers,
        ...(ctx.tryIt.testKey ? { testKey: ctx.tryIt.testKey } : {}),
      },
      method: site.sampleTarget.method,
      path: site.sampleTarget.path,
      ...(ctx.doc.openapi ? { openapiVersion: ctx.doc.openapi } : {}),
      servers: [op.servers, pathItem?.servers, ctx.doc.servers],
      params: allParams,
      sampleValues: sampleParamValues(ctx.sampleTools, allParams),
      media: mediaEntries,
      bodyRequired: facts.bodyRequired === true,
      ...(facts.bodyDescription ? { bodyDescription: facts.bodyDescription } : {}),
      ...(facts.example ? { bodyExample: facts.example } : {}),
      ...(facts.requestExamples ? { bodyExamples: facts.requestExamples.map(({ id, label, value }) => ({ id, label, value })) } : {}),
      auth,
      ...(ctx.doc.components?.securitySchemes ? { securitySchemes: ctx.doc.components.securitySchemes } : {}),
    }));
  }
  const extensions = extensionValues(ctx.extensions, op);
  if (extensions) facts.extensions = extensions;
  return facts;
}

/** A parameter's example for its row, in order: its own `example`; the first
 *  `examples` entry with an inline `value` (an `externalValue` is never
 *  fetched); its schema's `example`, then the first of its schema's
 *  `examples` (OAS 3.1). Falsy values, `null` included, count. */
function parameterExample(param: Pick<OpenApiParameter, "example" | "examples" | "schema">): unknown {
  if (param.example !== undefined) return param.example;
  for (const entry of Object.values(param.examples ?? {})) {
    if (entry && typeof entry === "object" && "value" in entry && entry.value !== undefined) return entry.value;
  }
  if (param.schema?.example !== undefined) return param.schema.example;
  return Array.isArray(param.schema?.examples) ? param.schema.examples[0] : undefined;
}

/** Where a parameter is declared: its index in the operation's list, or in the
 *  path item's shared list when the operation doesn't override it. */
function parameterSource(
  sourceBase: string,
  param: OpenApiParameter,
  own: OpenApiParameter[] | undefined,
  shared: OpenApiParameter[],
): string {
  const same = (p: OpenApiParameter) => p.name === param.name && p.in === param.in;
  const i = (own ?? []).findIndex(same);
  if (i !== -1) return pointerAt(sourceBase, "parameters", i);
  const j = shared.findIndex(same);
  const pathItem = sourceBase.slice(0, sourceBase.lastIndexOf("/"));
  return j !== -1 ? pointerAt(pathItem, "parameters", j) : sourceBase;
}

function addParameter(
  ctx: ParseContext,
  opCoord: Coordinate,
  param: OpenApiParameter,
  source: string,
  rawOp: Record<string, unknown> | undefined,
  rawSharedParams: unknown[] | undefined,
): Coordinate {
  const location = param.in as ParameterLocation;
  const coord = parameterCoordinate(opCoord, location, param.name);
  ctx.registry.register(coord, "parameter", { source });
  // Fold `allOf` first, as a field's schema is, so a wrapped array or object
  // keeps its type and fields.
  const schema = param.schema && foldAllOf(param.schema);
  const facts: ParameterFacts = {
    kind: "parameter",
    location,
    type: typeLabel(schema),
    required: param.required ?? location === "path",
    description: asString(param.description) ?? asString(schema?.description),
    deprecated: parameterDeprecated(param),
    constraints: constraintsOf(schema),
    default: schema?.default,
    enum: schema?.enum,
    example: parameterExample(param),
  };
  if (param.name.includes(".")) facts.name = param.name;
  const rawSchema = ctx.resolver.rawParameterSchema(rawOp?.parameters, rawSharedParams, param.name, location);
  const union = schema
    ? ctx.resolver.unionPreferRaw(rawSchema, schema, itemsOf(schema), coord)
    : undefined;
  if (union) facts.union = union;
  // The parameter object's own value wins over its schema's.
  const extensions = extensionValues(ctx.extensions, param, schema);
  if (extensions) facts.extensions = extensions;
  ctx.node(coord, "parameter", opCoord, facts, source);

  // An object (or array of objects) parameter lists its fields, as a body does.
  if (schema) {
    if (walkFields(ctx.resolver, schema, new Set(), (fieldPath, fieldSchema, required, _topLevelName, parentPath, rawField, kind, repeat) => {
      const parent = parentPath ? parameterFieldCoordinate(coord, parentPath) : coord;
      addField(ctx, parameterFieldCoordinate(coord, fieldPath), parent, fieldSchema, required, kind, source, rawField, repeat);
    }, rawSchema, "request")) warnFieldCeiling(ctx.registry, coord, source, `parameter ${param.name}`);
  }
  return coord;
}

function addResponseHeader(
  ctx: ParseContext,
  response: {
    opCoord: Coordinate;
    status: string;
    respCoord: Coordinate;
    respSource: string;
    rawResponse: unknown;
  },
  name: string,
  header: OpenApiHeader,
): void {
  const { opCoord, status, respCoord, respSource, rawResponse } = response;
  const coord = responseHeaderCoordinate(opCoord, status, name);
  const source = pointerAt(respSource, "headers", name);
  ctx.registry.register(coord, "parameter", { source });
  const headerContent = header.content as Record<string, OpenApiMediaType> | undefined;
  const sourceSchema = header.schema ?? primaryMediaEntry(headerContent)?.media.schema;
  const schema = sourceSchema && foldAllOf(sourceSchema);
  const facts: ParameterFacts = {
    kind: "parameter",
    location: "header",
    type: typeLabel(schema),
    required: header.required ?? false,
    description: asString(header.description) ?? asString(schema?.description),
    deprecated: header.deprecated,
    constraints: constraintsOf(schema),
    default: schema?.default,
    enum: schema?.enum,
    example: parameterExample(header),
  };
  if (name.includes(".")) facts.name = name;
  const rawSchema = ctx.resolver.rawResponseHeaderSchema(rawResponse, name);
  const union = schema
    ? ctx.resolver.unionPreferRaw(rawSchema, schema, itemsOf(schema), coord)
    : undefined;
  if (union) facts.union = union;
  const extensions = extensionValues(ctx.extensions, header, schema);
  if (extensions) facts.extensions = extensions;
  ctx.node(coord, "parameter", respCoord, facts, source);

  // An object header lists its fields, as an object parameter does.
  if (schema) {
    if (walkFields(ctx.resolver, schema, new Set(), (fieldPath, fieldSchema, required, _topLevelName, parentPath, rawField, kind, repeat) => {
      const parent = parentPath ? parameterFieldCoordinate(coord, parentPath) : coord;
      addField(ctx, parameterFieldCoordinate(coord, fieldPath), parent, fieldSchema, required, kind, source, rawField, repeat);
    }, rawSchema, "response")) warnFieldCeiling(ctx.registry, coord, source, `response header ${name}`);
  }
}

function addBodyFields(
  ctx: ParseContext,
  opCoord: Coordinate,
  schema: OpenApiSchema,
  sourceBase: string,
  role: FieldRole,
  rawSchema?: OpenApiSchema,
): Coordinate[] {
  const coords: Coordinate[] = [];
  if (walkFields(ctx.resolver, schema, new Set(), (fieldPath, fieldSchema, required, topLevelName, parentPath, rawField, kind, repeat) => {
    const coord = bodyFieldCoordinate(opCoord, fieldPath);
    // A nested body field parents to its container field; a top-level one
    // parents to the operation. Nesting is minted here because coordinates are
    // opaque — the view-model can never reconstruct hierarchy after the fact.
    const parent = parentPath ? bodyFieldCoordinate(opCoord, parentPath) : opCoord;
    // Rule 1 shadowing: a top-level body property that reads like a prefix is
    // legal but warned; an actual collision is a build error via the registry.
    if (topLevelName && isShadowingBodyProperty(topLevelName)) {
      ctx.registry.warnShadowing(coord, topLevelName, sourceBase);
    }
    addField(ctx, coord, parent, fieldSchema, required, kind, `${sourceBase}/requestBody`, rawField, repeat);
    coords.push(coord);
  }, rawSchema, role)) warnFieldCeiling(ctx.registry, opCoord, pointerAt(sourceBase, "requestBody"), "request body");
  return coords;
}

function addMediaBody(
  ctx: ParseContext,
  opCoord: Coordinate,
  entry: { mediaType: string; media: OpenApiMediaType },
  token: string,
  sourceBase: string,
  role: FieldRole,
  rawRequestBody: unknown,
): void {
  const mediaCoord = bodyMediaCoordinate(opCoord, token);
  const source = pointerAt(sourceBase, "requestBody", "content", entry.mediaType);
  ctx.registry.register(mediaCoord, "requestBody", { source });

  const schema = entry.media.schema;
  const rawSchema = ctx.resolver.rawMediaSchema(rawRequestBody, entry.mediaType);
  const facts: RequestBodyFacts = { kind: "requestBody", mediaType: entry.mediaType };
  const union = schema
    ? ctx.resolver.unionPreferRaw(rawSchema, schema, itemsOf(schema), mediaCoord)
    : undefined;
  if (union) facts.union = union;
  else if (schema) {
    const scalar = bodyScalarShape(schema);
    if (scalar) facts.scalar = scalar;
  }
  const example = resolveExampleValue(mediaExample(entry), role, ctx.sampleTools);
  if (example !== undefined) facts.example = { mediaType: entry.mediaType, value: example };
  ctx.node(mediaCoord, "requestBody", opCoord, facts, source);

  if (schema) {
    if (walkFields(ctx.resolver, schema, new Set(), (fieldPath, fieldSchema, required, _topLevelName, parentPath, rawField, kind, repeat) => {
      const coord = bodyMediaFieldCoordinate(opCoord, token, fieldPath);
      const parent = parentPath ? bodyMediaFieldCoordinate(opCoord, token, parentPath) : mediaCoord;
      addField(ctx, coord, parent, fieldSchema, required, kind, source, rawField, repeat);
    }, rawSchema, role)) warnFieldCeiling(ctx.registry, mediaCoord, source, `request body (${entry.mediaType})`);
  }
}

function addResponseMedia(
  ctx: ParseContext,
  response: { opCoord: Coordinate; status: string; respCoord: Coordinate; respSource: string },
  entry: { mediaType: string; media: OpenApiMediaType },
  token: string,
  rawResponse: unknown,
): void {
  const { opCoord, status, respCoord, respSource } = response;
  const mediaCoord = responseMediaCoordinate(opCoord, status, token);
  const source = pointerAt(respSource, "content", entry.mediaType);
  ctx.registry.register(mediaCoord, "responseMedia", { source });

  const schema = entry.media.schema;
  const rawSchema = ctx.resolver.rawMediaSchema(rawResponse, entry.mediaType);
  const facts: ResponseMediaFacts = { kind: "responseMedia", mediaType: entry.mediaType };
  const union = schema
    ? ctx.resolver.unionPreferRaw(rawSchema, schema, itemsOf(schema), mediaCoord)
    : undefined;
  if (union) facts.union = union;
  else if (schema) {
    const scalar = bodyScalarShape(schema);
    if (scalar) facts.scalar = scalar;
  }
  const example = resolveExampleValue(mediaExample(entry), "response", ctx.sampleTools);
  if (example !== undefined) facts.example = { mediaType: entry.mediaType, value: example };
  ctx.node(mediaCoord, "responseMedia", respCoord, facts, source);

  if (schema) {
    if (walkFields(ctx.resolver, schema, new Set(), (fieldPath, fieldSchema, required, _topLevelName, parentPath, rawField, kind, repeat) => {
      const coord = responseMediaFieldCoordinate(opCoord, status, token, fieldPath);
      const parent = parentPath
        ? responseMediaFieldCoordinate(opCoord, status, token, parentPath)
        : mediaCoord;
      addField(ctx, coord, parent, fieldSchema, required, kind, source, rawField, repeat);
    }, rawSchema, "response")) warnFieldCeiling(ctx.registry, mediaCoord, source, `${status} response (${entry.mediaType})`);
  }
}

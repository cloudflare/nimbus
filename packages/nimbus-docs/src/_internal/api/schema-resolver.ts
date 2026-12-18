import { joinPath, schemaCoordinate } from "./coordinates.js";
import {
  HTTP_METHODS,
  type HttpMethod,
  type OpenApiDocument,
  type OpenApiOperation,
  type OpenApiSchema,
} from "./openapi-types.js";
import type { Coordinate, UnionShape, VariantRef } from "./model.js";
import {
  branchesOf,
  collectObjectShape,
  foldAllOf,
  hasProperties,
  isPlainObject,
  itemsOf,
  mapValueSchema,
  primaryMediaSchema,
  typeLabel,
} from "./schema-algebra.js";

/** Number branches that share a title (`Destination 1`, `Destination 2`): the
 *  same name twice can't tell them apart. An inline branch labelled by its
 *  title takes the number too. */
function numberSharedTitles(variants: VariantRef[]): void {
  const counts = new Map<string, number>();
  for (const v of variants) if (v.title) counts.set(v.title, (counts.get(v.title) ?? 0) + 1);
  if (![...counts.values()].some((n) => n > 1)) return;
  const nth = new Map<string, number>();
  for (const v of variants) {
    const title = v.title;
    if (!title || (counts.get(title) ?? 0) < 2) continue;
    const n = (nth.get(title) ?? 0) + 1;
    nth.set(title, n);
    v.title = `${title} ${n}`;
    if (v.label === title) v.label = v.title;
  }
}

/** Would the raw (ref-preserving) doc recover any name the dereferenced walk
 * loses? — a bounded, cycle-safe scan of the dereferenced doc (component schemas
 * AND operation bodies/responses, including nested properties) that gates the
 * second parse. Triggers on a `oneOf`/`anyOf` (linkable union branches) OR a
 * typed map whose value is an object (a possibly-named `map<Name>`); a scalar
 * map (`map<string>`) needs nothing from the raw doc and does not trigger.
 * Short-circuits on the first hit; a spec with neither skips the second parse. */
export function docNeedsRawDoc(doc: OpenApiDocument): boolean {
  const seen = new WeakSet<object>();
  // A schema met again on its own path is a cycle: the field list stops there
  // and names the schema, which only the raw doc still knows.
  const path = new Set<object>();
  const has = (schema: OpenApiSchema | undefined): boolean => {
    if (!schema || typeof schema !== "object") return false;
    if (path.has(schema)) return true;
    if (seen.has(schema)) return false;
    seen.add(schema);
    path.add(schema);
    const found = scan(schema);
    path.delete(schema);
    return found;
  };
  const scan = (schema: OpenApiSchema): boolean => {
    const folded = foldAllOf(schema);
    if (Array.isArray(folded.oneOf) || Array.isArray(folded.anyOf)) return true;
    if (folded.items && has(folded.items)) return true;
    const ap = folded.additionalProperties;
    if (ap && typeof ap === "object") {
      // A map whose value is an object is, in the dereferenced doc, a resolved
      // (name-stripped) schema — the raw doc restores `map<Name>` and its link.
      const apFolded = foldAllOf(ap);
      if (apFolded.type === "object" || (apFolded.properties && Object.keys(apFolded.properties).length > 0)) return true;
      if (has(ap)) return true;
    }
    for (const prop of Object.values(folded.properties ?? {})) {
      if (has(prop)) return true;
    }
    return false;
  };
  const paramsHaveUnion = (params: unknown): boolean => {
    if (!Array.isArray(params)) return false;
    return params.some((p) => isPlainObject(p) && has(p.schema as OpenApiSchema | undefined));
  };
  // Operations and webhooks are shaped identically (path items), so both feed
  // the same scan — a union anywhere in a parameter, request body, or response
  // means the branches need the raw (ref-preserving) doc to recover their names.
  const itemHasUnion = (item: unknown): boolean => {
    if (!isPlainObject(item)) return false;
    if (paramsHaveUnion(item.parameters)) return true;
    for (const method of HTTP_METHODS) {
      const op = item[method] as OpenApiOperation | undefined;
      if (!op || typeof op !== "object") continue;
      if (paramsHaveUnion(op.parameters)) return true;
      if (has(primaryMediaSchema(op.requestBody?.content))) return true;
      for (const response of Object.values(op.responses ?? {})) {
        if (has(primaryMediaSchema(response?.content))) return true;
        for (const header of Object.values(response?.headers ?? {})) {
          if (has(header?.schema)) return true;
        }
      }
    }
    return false;
  };
  for (const schema of Object.values(doc.components?.schemas ?? {})) {
    if (has(schema)) return true;
  }
  for (const item of Object.values(doc.paths ?? {})) {
    if (itemHasUnion(item)) return true;
  }
  for (const item of Object.values((doc as { webhooks?: Record<string, unknown> }).webhooks ?? {})) {
    if (itemHasUnion(item)) return true;
  }
  return false;
}

export class SchemaResolver {
  constructor(
    private readonly rawDoc: OpenApiDocument | undefined,
    private readonly rawSchemas: Record<string, OpenApiSchema>,
    private readonly docSchemas: Record<string, unknown> | undefined,
  ) {}

  /**
   * The named-component value type of a typed map, recovered from the RAW
   * (ref-preserving) schema. Returns a linkable `VariantRef` only when the map's
   * value is a `$ref` to a known component; a scalar-valued map (`map<string>`)
   * or an anonymous inline value yields `undefined` (the plain `map<T>` label
   * already carries everything there is to show).
   */
  mapValueRef(rawSchema: OpenApiSchema | undefined): VariantRef | undefined {
    const eff = this.rawEffective(rawSchema);
    if (!eff || hasProperties(eff)) return undefined;
    const value = mapValueSchema(eff);
    if (!value) return undefined;
    const variant = this.resolveVariant(value);
    return variant.coordinate ? variant : undefined;
  }

  /** The named component a raw field schema (or its array items) points at
   *  directly, for showing the schema's name; `undefined` for an inline one. */
  namedRef(rawSchema: OpenApiSchema | undefined): VariantRef | undefined {
    const direct =
      rawSchema?.type === "array" && rawSchema.items ? rawSchema.items : rawSchema;
    const ref = typeof direct?.$ref === "string" ? direct.$ref : undefined;
    return ref?.startsWith("#/components/schemas/") ? this.resolveVariant({ $ref: ref }) : undefined;
  }

  /** Follow a raw `$ref`-alias chain (`Foo: { $ref: Bar }`) to its target. */
  rawAlias(name: string): OpenApiSchema | undefined {
    let schema = this.rawSchemas[name];
    const seen = new Set<string>([name]);
    while (schema && typeof schema.$ref === "string") {
      const target = schema.$ref.split("/").pop();
      if (!target || seen.has(target)) return undefined;
      seen.add(target);
      schema = this.rawSchemas[target];
    }
    return schema;
  }

  /**
   * Follow a `$ref` chain in the RAW doc to the pointed node — schemas,
   * requestBodies, or responses — so a body/response union recovers the named
   * branches the dereferenced tree flattened. Best-effort: no raw doc, a foreign
   * (non-`#/`) pointer, or a cycle returns `undefined`, and every caller falls
   * back to the dereferenced (unlinked) shape.
   */
  private rawDeref(node: OpenApiSchema | undefined): OpenApiSchema | undefined {
    if (!this.rawDoc || !node) return undefined;
    let current: unknown = node;
    const seen = new Set<string>();
    while (isPlainObject(current) && typeof current.$ref === "string") {
      if (seen.has(current.$ref)) return undefined;
      seen.add(current.$ref);
      current = this.rawPointer(current.$ref);
    }
    return isPlainObject(current) ? (current as OpenApiSchema) : undefined;
  }

  private rawPointer(ref: string): unknown {
    if (!ref.startsWith("#/")) return undefined;
    let node: unknown = this.rawDoc;
    for (const part of ref.slice(2).split("/")) {
      const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!isPlainObject(node)) return undefined;
      node = (node as Record<string, unknown>)[key];
    }
    return node;
  }

  /**
   * The raw (ref-resolved) object shape one level deep: properties unioned
   * across `allOf` branches (each `$ref` branch followed first). Used to walk the
   * raw tree in lockstep with the dereferenced one so a nested field's union
   * keeps its linkable branch names.
   */
  rawObjectShape(schema: OpenApiSchema | undefined): Record<string, OpenApiSchema> {
    const resolved = this.rawDeref(schema);
    if (!resolved) return {};
    const properties: Record<string, OpenApiSchema> = {};
    const seen = new Set<OpenApiSchema>();
    const visit = (s: OpenApiSchema | undefined): void => {
      const r = this.rawDeref(s) ?? s;
      if (!r || seen.has(r)) return;
      seen.add(r);
      for (const branch of r.allOf ?? []) visit(branch);
      if (r.properties) Object.assign(properties, r.properties);
    };
    visit(resolved);
    return properties;
  }

  /** The raw counterpart of a dereferenced field/array — ref-resolved and, for
   *  an array, descended into its items — so the raw union sits where the deref
   *  one does. */
  rawEffective(schema: OpenApiSchema | undefined): OpenApiSchema | undefined {
    const resolved = this.rawDeref(schema);
    if (!resolved) return undefined;
    if (resolved.type === "array" && resolved.items) return this.rawDeref(resolved.items) ?? resolved.items;
    return resolved;
  }

  /**
   * A field/body/response union, preferring the RAW schema so branch `$ref`s
   * become named, linked variants; falling back to the dereferenced shape (and
   * its array items) so an unmapped union still renders — unlinked, never empty.
   * With `base`, each inline branch that `anonymousBranches` mints under it gets
   * that node's coordinate, so the branch opens in place.
   */
  unionPreferRaw(
    raw: OpenApiSchema | undefined,
    deref: OpenApiSchema | undefined,
    derefItems: OpenApiSchema | undefined,
    base?: Coordinate,
  ): UnionShape | undefined {
    const shape =
      this.rawUnionOf(raw) ??
      this.unionOf(deref) ??
      (derefItems ? this.unionOf(derefItems) : undefined);
    if (shape && base !== undefined) {
      for (const { index } of this.anonymousBranches(raw, deref, derefItems)) {
        shape.variants[index]!.coordinate = joinPath(base, String(index + 1));
      }
    }
    return shape;
  }

  /**
   * The branches of a union that have no `$ref` yet structure of their own —
   * properties, or a union — each paired with its raw counterpart by position.
   * The walker mints one `variant` node per entry at `<base>.<1-based
   * position>`, so a position that is also a property name is left out rather
   * than collide with that field. Only the raw doc can tell an inline branch
   * from a dereferenced `$ref`, so without it (or out of step with it) nothing
   * qualifies and the branches stay labels.
   */
  anonymousBranches(
    raw: OpenApiSchema | undefined,
    deref: OpenApiSchema | undefined,
    derefItems: OpenApiSchema | undefined,
  ): AnonymousBranch[] {
    const container = deref && branchesOf(deref) ? deref : derefItems;
    const branches = container ? branchesOf(container) : undefined;
    if (!container || !branches) return [];
    const eff = this.rawEffective(raw);
    const rawBranches = eff ? branchesOf(this.rawFold(eff)) : undefined;
    if (!rawBranches || rawBranches.length !== branches.length) return [];
    const { properties } = collectObjectShape(container);
    const out: AnonymousBranch[] = [];
    branches.forEach((schema, index) => {
      const rawBranch = rawBranches[index]!;
      if (typeof rawBranch.$ref === "string") return;
      if (Object.hasOwn(properties, String(index + 1))) return;
      const folded = foldAllOf(schema);
      const shape = itemsOf(folded) ?? folded;
      if (!hasProperties(foldAllOf(shape)) && !branchesOf(shape)) return;
      out.push({ index, schema, raw: rawBranch });
    });
    return out;
  }

  /** The union of a raw schema, resolving `$ref`s (top-level, array items, and
   *  `allOf` branches) so a union hidden behind composition still surfaces with
   *  linkable branch names. */
  private rawUnionOf(schema: OpenApiSchema | undefined): UnionShape | undefined {
    const eff = this.rawEffective(schema);
    return eff ? this.unionOf(this.rawFold(eff)) : undefined;
  }

  /** Fold `allOf` in a raw schema, following each branch's `$ref` first — so a
   *  union contributed by a composed base (`allOf: [ { $ref } ]`) is not lost.
   *  Later branch wins; cycle-guarded by resolved-object identity. */
  private rawFold(schema: OpenApiSchema): OpenApiSchema {
    const merged: OpenApiSchema = {};
    const seen = new Set<OpenApiSchema>();
    const apply = (s: OpenApiSchema | undefined): void => {
      const resolved = this.rawDeref(s) ?? s;
      if (!resolved || seen.has(resolved)) return;
      seen.add(resolved);
      for (const branch of resolved.allOf ?? []) apply(branch);
      Object.assign(merged, resolved);
    };
    apply(schema);
    delete merged.allOf;
    return merged;
  }

  /** The raw (ref-preserving) operation object at `paths[path][method]`. */
  rawOperation(path: string, method: HttpMethod): Record<string, unknown> | undefined {
    return this.rawOpIn(this.rawDoc?.paths, path, method);
  }

  /** The raw (ref-preserving) operation object at `webhooks[key][method]`. */
  rawWebhook(key: string, method: HttpMethod): Record<string, unknown> | undefined {
    return this.rawOpIn((this.rawDoc as { webhooks?: unknown } | undefined)?.webhooks, key, method);
  }

  private rawOpIn(container: unknown, key: string, method: HttpMethod): Record<string, unknown> | undefined {
    const map = container as Record<string, unknown> | undefined;
    const item = map?.[key];
    const op = isPlainObject(item) ? item[method] : undefined;
    return isPlainObject(op) ? op : undefined;
  }

  /** Raw (ref-preserving) path-item-level shared parameters at `paths[path]`. */
  rawPathParameters(path: string): unknown[] | undefined {
    return this.rawParamsIn(this.rawDoc?.paths, path);
  }

  /** Raw (ref-preserving) path-item-level shared parameters at `webhooks[key]`. */
  rawWebhookParameters(key: string): unknown[] | undefined {
    return this.rawParamsIn((this.rawDoc as { webhooks?: unknown } | undefined)?.webhooks, key);
  }

  private rawParamsIn(container: unknown, key: string): unknown[] | undefined {
    const item = (container as Record<string, unknown> | undefined)?.[key];
    const params = isPlainObject(item) ? item.parameters : undefined;
    return Array.isArray(params) ? params : undefined;
  }

  /** Raw (ref-preserving) schema of a parameter, operation-level winning over
   *  path-item shared; a `$ref` parameter is dereferenced first. */
  rawParameterSchema(
    rawOpParams: unknown,
    rawSharedParams: unknown,
    name: string,
    location: string,
  ): OpenApiSchema | undefined {
    const find = (params: unknown): OpenApiSchema | undefined => {
      if (!Array.isArray(params)) return undefined;
      for (const entry of params) {
        const p = this.rawDeref(entry as OpenApiSchema | undefined) ?? entry;
        if (isPlainObject(p) && p.name === name && p.in === location) {
          return isPlainObject(p.schema) ? (p.schema as OpenApiSchema) : undefined;
        }
      }
      return undefined;
    };
    return find(rawOpParams) ?? find(rawSharedParams);
  }

  /** The primary media schema of a raw content-holder (requestBody/response),
   *  following a `$ref` to the holder first. */
  rawContentSchema(holder: unknown): OpenApiSchema | undefined {
    const resolved = this.rawDeref(holder as OpenApiSchema | undefined);
    const content = isPlainObject(resolved)
      ? (resolved.content as Record<string, { schema?: OpenApiSchema }> | undefined)
      : undefined;
    return content ? primaryMediaSchema(content) : undefined;
  }

  /** The raw (ref-preserving) schema for one specific media type of a body/
   *  response holder — the additional-media counterpart to `rawContentSchema`. */
  rawMediaSchema(holder: unknown, mediaType: string): OpenApiSchema | undefined {
    const resolved = this.rawDeref(holder as OpenApiSchema | undefined);
    const content = isPlainObject(resolved)
      ? (resolved.content as Record<string, { schema?: OpenApiSchema }> | undefined)
      : undefined;
    return content?.[mediaType]?.schema;
  }

  /** The raw (ref-preserving) schema of one response header, following a $ref
   *  to the response or the header first. Best-effort: absent raw data falls
   *  back to the dereferenced schema, like `rawContentSchema`. */
  rawResponseHeaderSchema(holder: unknown, name: string): OpenApiSchema | undefined {
    const resolved = this.rawDeref(holder as OpenApiSchema | undefined);
    const headers = isPlainObject(resolved)
      ? (resolved.headers as Record<string, unknown> | undefined)
      : undefined;
    const header = this.rawDeref(headers?.[name] as OpenApiSchema | undefined) ?? headers?.[name];
    if (!isPlainObject(header)) return undefined;
    return isPlainObject(header.schema)
      ? (header.schema as OpenApiSchema)
      : this.rawContentSchema(header);
  }

  private unionOf(schema: OpenApiSchema | undefined): UnionShape | undefined {
    if (!schema) return undefined;
    const folded = foldAllOf(schema);
    const branches = branchesOf(folded);
    if (!branches) return undefined;
    const shape: UnionShape = {
      kind: folded.oneOf ? "oneOf" : "anyOf",
      variants: branches.map((b, i) => this.resolveVariant(b, i)),
    };
    numberSharedTitles(shape.variants);
    // A `mapping` is meaningless (and invalid OpenAPI) without a `propertyName`;
    // gate its capture on the name so the view-model never carries a mapping the
    // generated Markdown — which renders it under the discriminator — would drop.
    const disc = folded.discriminator?.propertyName;
    if (typeof disc === "string" && disc.length > 0) {
      shape.discriminator = disc;
      const mapping = folded.discriminator?.mapping;
      if (mapping && Object.keys(mapping).length > 0) {
        shape.mapping = Object.entries(mapping).map(([value, ref]) => ({
          value,
          variant: this.resolveVariant({ $ref: ref }),
        }));
        // A mapped branch reads as it does in `variants`, numbered title included.
        for (const m of shape.mapping) {
          const twin = shape.variants.find((v) => v.name && v.name === m.variant.name);
          if (twin?.title) m.variant.title = twin.title;
        }
      }
    }
    return shape;
  }

  /** `index` is the branch's 0-based position, used only for the last-resort
   *  `Option N` label of an anonymous branch; omit it for a lone `$ref`. */
  private resolveVariant(branch: OpenApiSchema, index = 0): VariantRef {
    const ref = typeof branch.$ref === "string" ? branch.$ref : undefined;
    if (ref) {
      const name = ref.split("/").pop() ?? ref;
      // A branch/mapping `$ref` links to its schema page when that component
      // exists. Check BOTH the raw (ref-preserving) and the dereferenced
      // component sets: a spec whose only unions live in operations (not in
      // `components.schemas`) never triggers the raw parse, but the target
      // component is still a page — so a discriminator mapping must resolve
      // regardless of whether `rawDoc` was built.
      const out: VariantRef = { label: name, name };
      const title = this.schemaTitle(name);
      if (title) out.title = title;
      if (this.knownSchema(name)) out.coordinate = schemaCoordinate(name);
      return out;
    }
    const folded = this.foldBranch(branch);
    const out: VariantRef = { label: this.anonymousBranchLabel(branch, index, folded) };
    const title = typeof branch.title === "string" ? branch.title.trim() : "";
    if (title) out.title = title;
    // An inline scalar branch keeps what a scalar property shows: its literals
    // and description.
    if (!branchesOf(folded) && !hasProperties(folded)) {
      if (Array.isArray(folded.enum) && folded.enum.length > 0) out.enum = folded.enum;
      if (typeof folded.description === "string" && folded.description.trim()) {
        out.description = folded.description.trim();
      }
    }
    return out;
  }

  /** A component schema's own `title`, when it declares a non-empty one — the
   *  name the spec gives readers, over the key it gives tooling. */
  private schemaTitle(name: string): string | undefined {
    const schema = this.rawSchemas[name] ?? (this.docSchemas?.[name] as OpenApiSchema | undefined);
    const title = typeof schema?.title === "string" ? schema.title.trim() : "";
    return title || undefined;
  }

  /**
   * A readable label for a union branch with no `$ref`, in order: its own
   * `title`; the type of its folded `allOf` (or of the branch itself — the
   * existing `typeLabel`, so a typed branch keeps its label); a type inferred
   * from `enum`/`const` values; `object` when it has properties after folding
   * (covered by `typeLabel`); else `Option N` (1-based). Never `unknown` — that
   * stays the honest answer for an untyped *field*, but a branch always has its
   * position to fall back on.
   */
  private anonymousBranchLabel(branch: OpenApiSchema, index: number, folded: OpenApiSchema): string {
    const title = typeof branch.title === "string" ? branch.title.trim() : "";
    if (title) return title;
    // A nested union's kind word (`one of`) isn't a name: number it instead.
    if (branchesOf(folded)) return `Option ${index + 1}`;
    const type = typeLabel(folded);
    if (type !== "unknown") return type;
    return literalType(folded) ?? `Option ${index + 1}`;
  }

  /** `foldAllOf`, after following each raw `allOf` member's `$ref` (a no-op on a
   *  dereferenced branch), so a composed branch folds to its members' shape. */
  private foldBranch(branch: OpenApiSchema): OpenApiSchema {
    if (!Array.isArray(branch.allOf)) return branch;
    const members: OpenApiSchema[] = [];
    const seen = new Set<OpenApiSchema>();
    const visit = (s: OpenApiSchema | undefined): void => {
      const resolved = this.rawDeref(s) ?? s;
      if (!isPlainObject(resolved) || seen.has(resolved)) return;
      seen.add(resolved);
      for (const member of Array.isArray(resolved.allOf) ? resolved.allOf : []) visit(member);
      const { allOf: _allOf, $ref: _ref, ...rest } = resolved;
      members.push(rest);
    };
    visit(branch);
    return foldAllOf({ allOf: members });
  }

  private knownSchema(name: string): boolean {
    if (this.rawSchemas[name]) return true;
    const schemas = this.docSchemas as
      | Record<string, unknown>
      | undefined;
    return Boolean(schemas && name in schemas);
  }
}

/** One inline union branch the walker mints, with its raw counterpart when the raw doc has one. */
export interface AnonymousBranch {
  index: number;
  schema: OpenApiSchema;
  raw: OpenApiSchema;
}

/** The JSON type of a schema's `enum`/`const` literals (`string`, `integer`, …),
 *  joined `a | b` when mixed — or `undefined` when it declares neither. */
function literalType(schema: OpenApiSchema): string | undefined {
  const values = Array.isArray(schema.enum) ? [...schema.enum] : [];
  if ("const" in schema) values.push(schema.const);
  if (values.length === 0) return undefined;
  const types: string[] = [];
  for (const value of values) {
    if (value === undefined) continue;
    const type =
      value === null
        ? "null"
        : Array.isArray(value)
          ? "array"
          : typeof value === "number"
            ? Number.isInteger(value)
              ? "integer"
              : "number"
            : typeof value;
    if (!types.includes(type)) types.push(type);
  }
  // Integers are numbers: a mixed set reads as the wider `number`.
  if (types.includes("number") && types.includes("integer")) {
    types.splice(types.indexOf("integer"), 1);
  }
  return types.length > 0 ? types.join(" | ") : undefined;
}

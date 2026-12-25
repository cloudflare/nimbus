import { codeToHtml } from "shiki";
import { SHIKI_KNOWN } from "./shiki-langs.js";
import { collectionMountPrefix } from "./collection-mount.js";
import { projectMountContext } from "./project-mount-context.js";
import { usesPageAssets } from "./page-assets-config.js";

import { defaultCodeTransformers } from "./code-transformers.js";
import { highlightOnce, tokenClassCollector } from "./code-style-registry.js";
import type {
  ApiModel,
  ApiNav,
  ApiCodeSampleView,
  ApiExampleView,
  ApiPageProps,
} from "./api/api-view-types.js";
import {
  buildApiModel,
  getApiNav,
  getApiPageProps,
} from "../api/index.js";
import {
  activatePreparedApiNav,
  prepareApiNav,
  type PreparedApiNav,
} from "./api/prepared.js";
import { registerConfiguredApiProjector } from "./api-projector.js";
import { applyApiSidebarMode } from "./api/nav-bounds.js";
import { resolveSpecSource } from "./api/resolve-spec.js";
import {
  resolveApiFamily,
  resolveApiVersion,
  targetUrlFields,
} from "./api/resolve-versions.js";
import type { ApiSidebarMode, ApiSpec } from "../types.js";
import { unwrapModel } from "./api/model-handle.js";
import type { OperationFacts } from "./api/model.js";
import type { TryItLimits } from "./try-it/config.js";
import { operationPaths } from "./api/view-model.js";
import {
  apiNavList,
  recordApiNavList,
  stageApiNavList,
} from "./api/nav-list.js";

export {
  clearApiModelCache,
  getApiNav,
  getApiPageIndex,
  getApiPageProps,
  getApiRouteProvenance,
} from "../api/index.js";
export { buildApiModel, resolveSpecSource };
export {
  apiPageRoute,
  apiVersionQuery,
  pageUrl,
  resolveApiFamily,
  targetUrlFields,
} from "./api/resolve-versions.js";
export { prepareApiNav, preparedApiVersion } from "./api/prepared.js";

/** Stage the page list for one bundled API version. */
export async function stageApiModelNavList(
  root: string,
  collection: string,
  version: string | null,
  model: ApiModel,
  onDemandSidebar: boolean,
): Promise<void> {
  const list = apiNavList(
    getApiNav(model),
    operationPaths(unwrapModel(model)),
  );
  await stageApiNavList(root, list);
  recordApiNavList(root, collection, version, list.filename, onDemandSidebar);
}

/** Write each of the model's Try it plans into the staging folder, where the
 * dev server serves it and the build deploys it from (`_nimbus/try-it/`).
 * Files are named by their content, so an unchanged plan is left alone. */
export async function stageApiTryItPlans(
  root: string,
  model: ApiModel,
  proxy: { key: string; extraOrigins: string[]; limits: TryItLimits } | null,
  key: string,
  warn: (message: string) => void = () => {},
): Promise<void> {
  const { stageTryItPlan, stageTryItPolicy, planOrigins, MAX_SERVER_ORIGINS } = await import("./try-it/stage.js");
  const origins = new Set<string>();
  const crowded = new Map<string, number>();
  for (const node of unwrapModel(model).nodes.values()) {
    const tryIt = node.kind === "operation" ? (node.facts as OperationFacts).tryIt : undefined;
    if (!tryIt) continue;
    await stageTryItPlan(root, tryIt.file, JSON.stringify(tryIt.plan));
    for (const origin of planOrigins(tryIt.plan, (server, count) => crowded.set(server, count))) origins.add(origin);
  }
  if (proxy) for (const [server, count] of crowded) warn(`Try it's relay won't carry ${server}: its server variables spell ${count.toLocaleString("en")} origins, over ${MAX_SERVER_ORIGINS.toLocaleString("en")}. List fewer enum values, or send direct.`);
  await stageTryItPolicy(
    root,
    key,
    proxy ? { origins: [...origins].sort(), extraOrigins: proxy.extraOrigins, limits: proxy.limits } : null,
    warn,
  );
}

/** Where a projected page's navigation is bounded. Omitted = the full tree. */
interface ApiNavBounds {
  sidebar: ApiSidebarMode;
  mountPath: string;
  urlBasePath?: string;
  urlQuery?: string;
}

const preparedNavCache = new WeakMap<ApiModel, PreparedApiNav>();
const configuredModels = new Map<string, Promise<ApiModel>>();
const configuredBounds = new Map<string, ApiNavBounds>();
let configuredApi: ApiSpec[] = [];
let configuredRoot = "";

function configuredModelKey(collection: string, version: string | null): string {
  return `${collection}\0${version ?? ""}`;
}

export function registerConfiguredApiModel(
  collection: string,
  version: string | null,
  model: ApiModel,
  bounds?: ApiNavBounds,
): void {
  const key = configuredModelKey(collection, version);
  configuredModels.set(key, Promise.resolve(model));
  if (bounds) configuredBounds.set(key, bounds);
  else configuredBounds.delete(key);
}

export function configureApiProjector(
  api: ApiSpec[],
  root: string,
): void {
  configuredApi = api;
  configuredRoot = root;
  configuredModels.clear();
  configuredBounds.clear();
}

function preparedNavOf(model: ApiModel): PreparedApiNav {
  let prepared = preparedNavCache.get(model);
  if (!prepared) {
    prepared = prepareApiNav(getApiNav(model));
    preparedNavCache.set(model, prepared);
  }
  return prepared;
}

function projectedNav(
  model: ApiModel,
  coordinate: string,
  overview: boolean,
  bounds?: ApiNavBounds,
): ApiNav {
  const nav = activatePreparedApiNav(preparedNavOf(model), coordinate);
  return bounds
    ? applyApiSidebarMode(nav, {
        mode: bounds.sidebar,
        mountPath: bounds.mountPath,
        urlBasePath: bounds.urlBasePath,
        urlQuery: bounds.urlQuery,
        overview,
      })
    : nav;
}

function sampleLanguage(lang: string): string {
  const name = lang.toLowerCase();
  if (name === "curl") return "bash";
  return SHIKI_KNOWN.has(name) ? name : "text";
}

function exampleSource(example: ApiExampleView): string {
  return typeof example.value === "string" && !example.mediaType.includes("json")
    ? example.value
    : JSON.stringify(example.value, null, 2);
}

let codeHighlightCalls = 0;
export function getApiCodePreparationMetrics() {
  return { highlightCalls: codeHighlightCalls };
}
export function resetApiCodePreparationMetrics(): void {
  codeHighlightCalls = 0;
}

// Keyed by language and code alone: the themes and transformers below are
// fixed. Anything that makes them vary has to join the key.
function highlight(code: string, lang: string): Promise<string> {
  return highlightOnce(`${lang}\0${code}`, async () => {
    codeHighlightCalls++;
    const classes = new Set<string>();
    const html = await codeToHtml(code, {
      lang,
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      transformers: [
        ...defaultCodeTransformers({ classTokens: true }),
        tokenClassCollector(classes),
      ],
    });
    return { html, classes: [...classes] };
  });
}

export async function prepareExample<T extends ApiExampleView>(example: T): Promise<T> {
  return {
    ...example,
    highlightedHtml: await highlight(
      exampleSource(example),
      example.mediaType.includes("json") ? "json" : "text",
    ),
  };
}

export async function prepareSample(
  sample: ApiCodeSampleView,
): Promise<ApiCodeSampleView> {
  return {
    ...sample,
    highlightedHtml: await highlight(sample.source, sampleLanguage(sample.lang)),
  };
}

export async function prepareApiPageCode(
  page: ApiPageProps,
): Promise<ApiPageProps> {
  if (page.kind !== "operation") return page;
  return {
    ...page,
    ...(page.example ? { example: await prepareExample(page.example) } : {}),
    ...(page.requestExamples
      ? {
          requestExamples: await Promise.all(
            page.requestExamples.map(async (example) => ({
              ...(await prepareExample(example)),
              ...(example.samples
                ? { samples: await Promise.all(example.samples.map(prepareSample)) }
                : {}),
            })),
          ),
        }
      : {}),
    samples: await Promise.all(page.samples.map(prepareSample)),
    ...(page.additionalBodies
      ? {
          additionalBodies: await Promise.all(
            page.additionalBodies.map(async (body) => ({
              ...body,
              ...(body.example
                ? { example: await prepareExample(body.example) }
                : {}),
            })),
          ),
        }
      : {}),
    responses: await Promise.all(
      page.responses.map(async (response) => ({
        ...response,
        ...(response.example
          ? { example: await prepareExample(response.example) }
          : {}),
        ...(response.additionalMedia
          ? {
              additionalMedia: await Promise.all(
                response.additionalMedia.map(async (media) => ({
                  ...media,
                  ...(media.example
                    ? { example: await prepareExample(media.example) }
                    : {}),
                })),
              ),
            }
          : {}),
      })),
    ),
  };
}

export async function projectApiModelPage(
  model: ApiModel,
  coordinate: string,
  bounds?: ApiNavBounds,
): Promise<{ page: ApiPageProps; nav: ApiNav }> {
  const page = getApiPageProps(model, coordinate);
  return {
    page: await prepareApiPageCode(page),
    nav: projectedNav(model, coordinate, page.kind === "api", bounds),
  };
}

function configuredTarget(collection: string, version: string | null) {
  const target = resolveApiVersion(configuredApi, collection, version, projectMountContext(configuredRoot));
  if (!target || !configuredRoot) {
    throw new Error(
      `nimbus-docs: API model for collection "${collection}"${version ? ` version "${version}"` : ""} was not configured by the Nimbus integration.`,
    );
  }
  return target;
}

function configuredApiModel(
  collection: string,
  version: string | null,
): Promise<ApiModel> {
  const key = configuredModelKey(collection, version);
  let model = configuredModels.get(key);
  if (!model) {
    const target = configuredTarget(collection, version);
    // Query-mode targets publish at the version-free family URL with the
    // version in the query; the model's URL fields drive every generated
    // same-version link (ModelView.href), so they must match the loader's.
    const queryUrl = targetUrlFields(target);
    configuredBounds.set(key, {
      sidebar: target.sidebar,
      mountPath: target.mountPath,
      ...queryUrl,
    });
    model = resolveSpecSource(
      {
        collection: target.namespace,
        spec: target.spec,
        label: target.label,
        mountPath: target.mountPath,
        ...queryUrl,
        requireOperationId: target.requireOperationId,
        schemaPages: target.schemaPages,
        routes: target.routes,
        samples: target.samples,
        extensions: target.extensions,
      },
      configuredRoot,
    ).then(buildApiModel);
    configuredModels.set(key, model);
    model.catch(() => {
      if (configuredModels.get(key) === model) configuredModels.delete(key);
    });
  }
  return model;
}

export async function projectConfiguredApiPage(
  collection: string,
  version: string | null,
  coordinate: string,
): Promise<{ page: ApiPageProps; nav: ApiNav }> {
  const model = await configuredApiModel(collection, version);
  return projectApiModelPage(
    model,
    coordinate,
    configuredBounds.get(configuredModelKey(collection, version)),
  );
}

/**
 * Every configured API version's full navigation and sidebar bounds: what
 * sidebar rows are made from. Reuses the models the content loader built.
 */
export async function configuredApiNavs(): Promise<
  Array<{ nav: ApiNav } & ApiNavBounds>
> {
  const navs: Array<{ nav: ApiNav } & ApiNavBounds> = [];
  for (const entry of configuredApi) {
    if (usesPageAssets(configuredRoot, entry.collection)) continue;
    for (const target of resolveApiFamily(entry, collectionMountPrefix(entry.collection, projectMountContext(configuredRoot)))) {
      const model = await configuredApiModel(entry.collection, target.version);
      navs.push({ nav: getApiNav(model), sidebar: target.sidebar, mountPath: target.mountPath });
    }
  }
  return navs;
}

/** Page props without highlighted code or navigation, for Markdown output. */
export async function projectConfiguredApiPageProps(
  collection: string,
  version: string | null,
  coordinate: string,
): Promise<ApiPageProps> {
  return getApiPageProps(
    await configuredApiModel(collection, version),
    coordinate,
  );
}

/** A version's whole navigation, with no page active. */
export async function projectConfiguredApiVersionNav(
  collection: string,
  version: string | null,
): Promise<ApiNav> {
  return getApiNav(await configuredApiModel(collection, version));
}

/** A page's navigation alone. The overview is the collection's own coordinate. */
export async function projectConfiguredApiNav(
  collection: string,
  version: string | null,
  coordinate: string,
): Promise<ApiNav> {
  const model = await configuredApiModel(collection, version);
  return projectedNav(
    model,
    coordinate,
    coordinate === collection,
    configuredBounds.get(configuredModelKey(collection, version)),
  );
}

registerConfiguredApiProjector({
  page: projectConfiguredApiPage,
  pageProps: projectConfiguredApiPageProps,
  nav: projectConfiguredApiNav,
  versionNav: projectConfiguredApiVersionNav,
});

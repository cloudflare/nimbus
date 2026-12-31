import type { HastPluginInput, PluginFactoryContext } from "satteri";
import { REVIEW_DECORATION, REVIEW_WRAPPER, REVIEWING } from "../_internal/review/hooks.js";
import { isTrustedPlugin, trustSiteHastPlugin } from "./trusted.js";
import type { HastPluginDefinition, HastVisitorContext } from "./types.js";

type ReviewContext = Pick<HastVisitorContext, "data"> | Pick<PluginFactoryContext, "data">;
type Properties = Record<string, unknown>;
type HastPluginFactory = (ctx: PluginFactoryContext) => HastPluginInput;

/**
 * Trusts one hast plugin for review mode. Returns a new registration; the
 * plugin itself stays untrusted wherever else it's registered.
 */
export function trustForReview(plugin: HastPluginDefinition | HastPluginFactory): HastPluginInput {
  if (!plugin || Array.isArray(plugin) || (typeof plugin !== "object" && typeof plugin !== "function")) {
    throw new TypeError("trustForReview() takes one hast plugin: a definition or a factory.");
  }
  if (isTrustedPlugin(plugin, "mdast")) return plugin;
  const registration: HastPluginFactory =
    typeof plugin === "function" ? (ctx) => (plugin as HastPluginFactory)(ctx) : () => plugin as HastPluginDefinition;
  Object.defineProperty(registration, "name", { value: plugin.name });
  return trustSiteHastPlugin(registration);
}

/** Whether review mode is stamping this document. */
export function reviewing(ctx: ReviewContext): boolean {
  return (ctx.data as Record<symbol, unknown> | undefined)?.[REVIEWING] === true;
}

/** Marks an element a plugin wraps around one Markdown block, while reviewing. */
export function reviewWrapper<P extends Properties>(ctx: ReviewContext, properties: P): P {
  return reviewing(ctx) ? { ...properties, [REVIEW_WRAPPER]: "" } : properties;
}

/** Marks an element a plugin adds, while reviewing. */
export function reviewDecoration<P extends Properties>(ctx: ReviewContext, properties: P): P {
  return reviewing(ctx) ? { ...properties, [REVIEW_DECORATION]: "" } : properties;
}

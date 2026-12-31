import type { MdastPluginInput, PluginFactoryContext } from "satteri";

export const REVIEW_DECORATION = "data-nbr-decoration";
export const REVIEW_WRAPPER = "data-nbr-wrapper";
export const REVIEWING = Symbol.for("@cloudflare/nimbus-docs/reviewing/v1");
export const CODE_STAMP = "nimbus-review-source";

export interface ReviewHooks {
  active(): boolean;
  stamp(options: { sitePlugins: boolean }, ctx: PluginFactoryContext): MdastPluginInput;
  recordAdmonitions(file: string, source: string, options: { typeAliases?: Record<string, string> }): void;
  scope<T>(render: () => T): T;
}

const HOOKS_KEY = Symbol.for("@cloudflare/nimbus-docs/review-hooks/v1");
const slot = globalThis as typeof globalThis & { [HOOKS_KEY]?: ReviewHooks };

export function setReviewHooks(hooks: ReviewHooks | undefined): void {
  slot[HOOKS_KEY] = hooks;
}

export function reviewHooks(): ReviewHooks | undefined {
  const hooks = slot[HOOKS_KEY];
  return hooks?.active() ? hooks : undefined;
}

export function reviewStamp(sitePlugins: () => boolean): MdastPluginInput {
  return (ctx) => reviewHooks()?.stamp({ sitePlugins: sitePlugins() }, ctx) ?? null;
}

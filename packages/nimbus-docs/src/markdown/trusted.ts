const TRUSTED_KEY = Symbol.for("@cloudflare/nimbus-docs/trusted-markdown-plugins/v1");
const SITE_KEY = Symbol.for("@cloudflare/nimbus-docs/trusted-site-hast-plugins/v1");
const trustedGlobal = globalThis as typeof globalThis & { [TRUSTED_KEY]?: WeakSet<object>; [SITE_KEY]?: WeakSet<object> };
const trusted = (trustedGlobal[TRUSTED_KEY] ??= new WeakSet());
const siteHast = (trustedGlobal[SITE_KEY] ??= new WeakSet());

export function trustPlugin<T extends object>(plugin: T): T {
  trusted.add(plugin);
  return plugin;
}

export function trustSiteHastPlugin<T extends object>(plugin: T): T {
  siteHast.add(plugin);
  return plugin;
}

export function isTrustedPlugin(plugin: unknown, slot: "hast" | "mdast" = "mdast"): boolean {
  if (!plugin) return true;
  if (Array.isArray(plugin)) return plugin.every((entry) => isTrustedPlugin(entry, slot));
  if (typeof plugin !== "object" && typeof plugin !== "function") return false;
  return trusted.has(plugin) || (slot === "hast" && siteHast.has(plugin));
}

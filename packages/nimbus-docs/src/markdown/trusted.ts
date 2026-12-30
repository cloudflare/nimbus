const TRUSTED_KEY = Symbol.for("@cloudflare/nimbus-docs/trusted-markdown-plugins/v1");
const trustedGlobal = globalThis as typeof globalThis & { [TRUSTED_KEY]?: WeakSet<object> };
const trusted = (trustedGlobal[TRUSTED_KEY] ??= new WeakSet());

export function trustPlugin<T extends object>(plugin: T): T {
  trusted.add(plugin);
  return plugin;
}

export function isTrustedPlugin(plugin: unknown): boolean {
  if (!plugin) return true;
  if (Array.isArray(plugin)) return plugin.every(isTrustedPlugin);
  return typeof plugin === "object" || typeof plugin === "function" ? trusted.has(plugin) : false;
}

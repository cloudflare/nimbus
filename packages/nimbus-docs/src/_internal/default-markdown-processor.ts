import { isSatteriProcessor, satteri } from "@astrojs/markdown-satteri";
import type { Features, HastPluginInput, MdastPluginInput } from "satteri";
import { isTrustedPlugin } from "../markdown/trusted.js";
import { reviewStamp } from "./review/hooks.js";

export function createDefaultMarkdownProcessor(options: {
  hastPlugins?: HastPluginInput[];
  mdastPlugins?: MdastPluginInput[];
  features?: Features;
}): ReturnType<typeof satteri> {
  const hastPlugins = ((options.hastPlugins ?? []) as unknown[]).flat(Infinity) as HastPluginInput[];
  const mdastPlugins = ((options.mdastPlugins ?? []) as unknown[]).flat(Infinity) as MdastPluginInput[];
  const sitePlugins =
    hastPlugins.some((plugin) => !isTrustedPlugin(plugin, "hast")) || mdastPlugins.some((plugin) => !isTrustedPlugin(plugin, "mdast"));
  return sealPlugins(
    satteri({
      hastPlugins,
      mdastPlugins: [...mdastPlugins, reviewStamp({ sitePlugins })],
      features: { ...options.features },
    }),
  );
}

const sealed = new WeakSet<object>();

export const isSealed = (processor: object) => sealed.has(processor);

export function sealPlugins<P extends ReturnType<typeof satteri>>(processor: P): P {
  sealed.add(processor);
  const { options } = processor;
  for (const key of ["hastPlugins", "mdastPlugins"] as const)
    Object.defineProperty(options, key, { value: Object.freeze(options[key]), writable: false, configurable: false });
  Object.defineProperty(processor, "options", { value: options, writable: false, configurable: false });
  return processor;
}

/**
 * The features `processor` renders with, on top of Astro's `gfm` and
 * `smartypants`. A processor other than Sätteri gets Astro's two only.
 */
export function processorFeatures(
  processor: unknown,
  astro: { gfm: boolean; smartPunctuation: boolean },
): Features {
  const own =
    processor &&
    typeof processor === "object" &&
    isSatteriProcessor(processor as Parameters<typeof isSatteriProcessor>[0])
      ? (processor as ReturnType<typeof satteri>).options.features
      : undefined;
  return { ...astro, ...own };
}

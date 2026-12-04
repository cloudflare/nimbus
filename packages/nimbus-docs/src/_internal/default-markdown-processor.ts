import { isSatteriProcessor, satteri } from "@astrojs/markdown-satteri";
import type { Features, HastPluginInput, MdastPluginInput } from "satteri";
import { isTrustedPlugin } from "../markdown/trusted.js";
import { reviewStamp } from "./review/hooks.js";

export function createDefaultMarkdownProcessor(options: {
  hastPlugins?: HastPluginInput[];
  mdastPlugins?: MdastPluginInput[];
  features?: Features;
}): ReturnType<typeof satteri> {
  const sitePlugins = [...(options.hastPlugins ?? []), ...(options.mdastPlugins ?? [])].some(
    (plugin) => !isTrustedPlugin(plugin),
  );
  return satteri({
    hastPlugins: options.hastPlugins ?? [],
    mdastPlugins: [...(options.mdastPlugins ?? []), reviewStamp({ sitePlugins })],
    features: { ...options.features },
  });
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

import { isSatteriProcessor, satteri } from "@astrojs/markdown-satteri";
import type { Features, HastPluginInput, MdastPluginInput } from "satteri";
import { isTrustedPlugin, trustPlugin } from "../markdown/trusted.js";
import { reviewStamp } from "./review/hooks.js";

type Processor = ReturnType<typeof satteri>;

const running = new WeakMap<object, Set<Processor>>();

const addsSitePlugins = ({ options }: Processor) =>
  !isTrustedPlugin(options.hastPlugins, "hast") || !isTrustedPlugin(options.mdastPlugins, "mdast");

export function createDefaultMarkdownProcessor(options: {
  hastPlugins?: HastPluginInput[];
  mdastPlugins?: MdastPluginInput[];
  features?: Features;
}): Processor {
  const processors = new Set<Processor>();
  const stamp = trustPlugin(reviewStamp(() => [...processors].some(addsSitePlugins)) as object) as MdastPluginInput;
  const processor = satteri({
    hastPlugins: options.hastPlugins ?? [],
    mdastPlugins: [...(options.mdastPlugins ?? []), stamp],
    features: { ...options.features },
  });
  running.set(processor, processors.add(processor));
  return processor;
}

/** Also checks the plugins of `copy`, made from `processor`, before review mode edits a page. */
export function trackCopy(processor: object, copy: Processor): void {
  const processors = running.get(processor);
  if (processors) running.set(copy, processors.add(copy));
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

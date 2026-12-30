import path from "node:path";
import { fileURLToPath } from "node:url";
import { isSatteriProcessor, satteri } from "@astrojs/markdown-satteri";
import {
  defineMdastPlugin,
  mdxToMdast,
  type Features,
  type MdastNode,
  type MdastVisitorContext,
} from "satteri";
import type { MarkdownProcessor } from "astro/markdown";
import { trustPlugin } from "../markdown/trusted.js";
import { trackCopy } from "./default-markdown-processor.js";
import { transparentProxy } from "./transparent-proxy.js";
import { reviewHooks } from "./review/hooks.js";
import {
  parseAdmonitions,
  type AdmonitionTransformOptions,
} from "./admonition-transform.js";

export interface AdmonitionOptions extends AdmonitionTransformOptions {
  contentDirs: readonly string[];
  skip?: (filePath: string) => boolean;
  /**
   * Also in scope: a file outside `contentDirs` that is a recorded entry
   * of a page or partials collection. Asked per file at compile time.
   */
  isRecorded?: (filePath: string) => boolean;
}
export function satteriAdmonitions(
  options: AdmonitionOptions,
  features: Features = {},
) {
  const directories = options.contentDirs.map(
    (dir) => path.resolve(dir) + path.sep,
  );
  return () => {
    let handled = false;
    function transform(node: Readonly<MdastNode>, ctx: MdastVisitorContext) {
      if (handled) return;
      handled = true;
      if (
        ctx.sourceFormat !== "mdx" ||
        !ctx.fileURL ||
        !ctx.source.includes(":::")
      )
        return;
      const filePath = fileURLToPath(ctx.fileURL);
      if (
        !filePath.endsWith(".mdx") ||
        ctx.fileURL.search ||
        !(
          directories.some((dir) => filePath.startsWith(dir)) ||
          options.isRecorded?.(filePath)
        ) ||
        options.skip?.(filePath)
      )
        return;
      // Astro exposes parser features per processor, not per file. A scoped
      // native parse keeps Markdown and opt-out files on their original path.
      let root: Readonly<MdastNode> | undefined = ctx.parent(node);
      while (root && root.type !== "root") root = ctx.parent(root);
      if (!root) return;
      // Astro can override boolean GFM/smartypants in mdx() without exposing
      // the resolved options to plugins. Match its original native tree rather
      // than silently changing unrelated Markdown on the scoped reparse.
      const shape = (tree: unknown) =>
        JSON.stringify(tree, (key, value) =>
          key === "position" || key === "data" ? undefined : value,
        );
      const original = shape(root);
      const candidates = [
        features,
        ...[false, true].flatMap((gfm) =>
          [false, true].map((smartPunctuation) => ({
            ...features,
            gfm: typeof features.gfm === "object" ? features.gfm : gfm,
            smartPunctuation:
              typeof features.smartPunctuation === "object"
                ? features.smartPunctuation
                : smartPunctuation,
          })),
        ),
      ];
      const effective = candidates.find(
        (candidate) =>
          shape(mdxToMdast(ctx.source, { features: candidate })) === original,
      );
      if (!effective) {
        ctx.report({
          message:
            "Admonitions skipped because the compiler AST contains earlier transformations that cannot be safely reparsed.",
          severity: "warning",
        });
        return;
      }
      const review = reviewHooks();
      review?.recordAdmonitions(filePath, ctx.source, { typeAliases: options.typeAliases });
      ctx.setProperty(
        root,
        "children",
        parseAdmonitions(ctx.source, options, effective, { restorePositions: Boolean(review) }).children,
      );
    }
    return defineMdastPlugin({
      name: "nimbus-admonitions",
      paragraph: transform,
      containerDirective: transform,
    });
  };
}
export function configureAdmonitions<T extends MarkdownProcessor>(
  processor: T,
  options: AdmonitionOptions,
  features: Features = {},
  optionPath = "markdown.processor",
): T {
  if (
    !isSatteriProcessor(processor) ||
    typeof processor.createMdxRenderer !== "function"
  ) {
    throw new Error(
      `Nimbus admonitions require Astro's native Sätteri MDX pipeline. Use a compatible Sätteri processor for ${optionPath}, remove the override to inherit one, or set admonitions: false.`,
    );
  }
  const settings = processor.options as NonNullable<
    Parameters<typeof satteri>[0]
  >;
  // MDX inspects processor options before delegating to createMdxRenderer.
  // Override both without mutating the reusable processor or its Markdown path.
  const configured = satteri({
    ...settings,
    features: { ...settings.features },
    mdastPlugins: [
      trustPlugin(satteriAdmonitions(options, { ...features, ...settings.features })),
      ...(settings.mdastPlugins ?? []),
    ],
  });
  trackCopy(processor, configured);
  const overrides = new Map<PropertyKey, unknown>([
    ["options", configured.options],
    ["createMdxRenderer", configured.createMdxRenderer],
  ]);
  return transparentProxy(processor, overrides);
}

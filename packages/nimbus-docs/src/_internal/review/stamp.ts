import { fileURLToPath } from "node:url";
import { defineMdastPlugin } from "satteri";
import type { MdastPluginInput, PluginFactoryContext } from "satteri";
import { CODE_STAMP } from "./hooks.js";
import { ITEM_PARENTS, TEXT_HOLDERS } from "./registry.js";
import { recordCompile, reviewState, takePreparation } from "./state.js";

type Stampable = {
  type: string;
  name?: string | null;
  depth?: number;
  ordered?: boolean | null;
  meta?: string | null;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Stampable[];
  data?: Record<string, unknown>;
};

const ITEM_MARK = { "data-nbr-item": "" };
const inItem = (item: Stampable | undefined, parent: Stampable | undefined) =>
  item?.type === "mdxJsxFlowElement" && parent?.type === "mdxJsxFlowElement" && Boolean(parent.name) && ITEM_PARENTS[item.name ?? ""] === parent.name;

const UNPROVABLE = new Set(["mdxTextExpression", "mdxFlowExpression", "mdxJsxFlowElement", "html"]);

const TAGS: Record<string, string> = {
  paragraph: "p",
  thematicBreak: "hr",
  blockquote: "blockquote",
  listItem: "li",
  table: "table",
  tableRow: "tr",
  emphasis: "em",
  strong: "strong",
  delete: "del",
  inlineCode: "code",
  link: "a",
  linkReference: "a",
  image: "img",
  imageReference: "img",
};

function tagOf(node: Stampable, ancestors: Stampable[]): string | undefined {
  if (node.type === "heading") return `h${node.depth}`;
  if (node.type === "list") return node.ordered ? "ol" : "ul";
  if (node.type === "tableCell") return ancestors.at(-2)?.children?.[0] === ancestors.at(-1) ? "th" : "td";
  return TAGS[node.type];
}

export function stampPlugin(options: { sitePlugins: boolean }, ctx: PluginFactoryContext): MdastPluginInput {
  if (!reviewState().active || ctx.fileURL?.protocol !== "file:") return null;
  const preparation = takePreparation(fileURLToPath(ctx.fileURL), ctx.source);
  if (!preparation) return null;
  const { source, features } = ctx;
  if (options.sitePlugins)
    return defineMdastPlugin({
      name: "nimbus-review-compile",
      after() {
        recordCompile(preparation.file, source, features);
      },
    });
  return defineMdastPlugin({
    name: "nimbus-review-stamp",
    options: { position: true },
    after(root: unknown, context: { setProperty(node: never, key: "data" | "meta", value: unknown): void; appendChild(node: never, child: never): void }) {
      recordCompile(preparation.file, source, features);
      const provable = (node: Stampable): boolean => !UNPROVABLE.has(node.type) && (node.children ?? []).every(provable);
      const walk = (node: Stampable, ancestors: Stampable[]) => {
        const tag = tagOf(node, ancestors);
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        if (node.type === "code" && start !== undefined && end !== undefined) {
          const from = preparation.map.toOriginal(start + preparation.shift, "start");
          const to = preparation.map.toOriginal(end + preparation.shift, "end");
          if (from !== undefined && to !== undefined)
            context.setProperty(node as never, "meta", `${node.meta ?? ""} ${CODE_STAMP}=${preparation.file.id}.${preparation.file.rev}.${from + preparation.base}-${to + preparation.base}`.trim());
        }
        if (tag && start !== undefined && end !== undefined && provable(node)) {
          const from = preparation.map.toOriginal(start + preparation.shift, "start");
          const to = preparation.map.toOriginal(end + preparation.shift, "end");
          if (from !== undefined && to !== undefined) {
            const data = node.data ?? {};
            const hProperties = (data.hProperties as Record<string, unknown> | undefined) ?? {};
            const range = `${from + preparation.base}-${to + preparation.base}`;
            context.setProperty(node as never, "data", {
              ...data,
              hProperties: { ...hProperties, "data-nbr": `${preparation.file.id}.${preparation.file.rev}.${range}`, ...(inItem(ancestors.at(-1), ancestors.at(-2)) ? ITEM_MARK : {}) },
            });
          }
        }
        if (node.type === "mdxJsxFlowElement" && !node.children?.length && TEXT_HOLDERS.has(node.name ?? "") && start !== undefined && end !== undefined) {
          const close = source.slice(start, end).lastIndexOf("</");
          const at = close > 0 ? preparation.map.toOriginal(start + close + preparation.shift, "start") : undefined;
          if (at !== undefined) {
            const stamp = `${preparation.file.id}.${preparation.file.rev}.${at + preparation.base}-${at + preparation.base}`;
            context.appendChild(node as never, { type: "paragraph", children: [], data: { hProperties: { "data-nbr": stamp, ...(inItem(node, ancestors.at(-1)) ? ITEM_MARK : {}) } } } as never);
          }
        }
        node.children?.forEach((child) => walk(child, [...ancestors, node]));
      };
      walk(root as unknown as Stampable, []);
    },
  } as never);
}

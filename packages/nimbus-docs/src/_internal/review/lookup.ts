import { markdownToMdast, mdxToMdast } from "satteri";
import { parseAdmonitions } from "../admonition-transform.js";
import { stringIndexer } from "./offset-map.js";
import { blankFrontmatter } from "../frontmatter.js";
import { latestCompile, type ReviewFile } from "./state.js";

interface Position {
  start: { offset?: number; line: number };
  end: { offset?: number };
}

export interface MdastNode {
  name?: string | null;
  lang?: string | null;
  type: string;
  depth?: number;
  ordered?: boolean | null;
  value?: string;
  alt?: string | null;
  children?: MdastNode[];
  position?: Position;
}

export function featuresOf(file: ReviewFile): Record<string, unknown> | undefined {
  return latestCompile(file.id)?.features as Record<string, unknown> | undefined;
}

export function parseLike(file: ReviewFile, text: string): MdastNode | undefined {
  const compiled = latestCompile(file.id);
  if (!compiled) return undefined;
  const features = { ...compiled.features, frontmatter: false };
  const blank = blankFrontmatter(text);
  const bom = blank.charCodeAt(0) === 0xfeff ? 1 : 0;
  const root = (
    !file.path.endsWith(".mdx")
      ? markdownToMdast(blank, { features })
      : compiled.admonitions
        ? parseAdmonitions(blank.slice(bom), compiled.admonitions, features, { restorePositions: true })
        : mdxToMdast(blank, { features })
  ) as MdastNode;
  const index = stringIndexer(text);
  const reindex = (node: MdastNode) => {
    if (node.position?.start.offset !== undefined) node.position.start.offset = index(node.position.start.offset);
    if (node.position?.end.offset !== undefined) node.position.end.offset = index(node.position.end.offset);
    node.children?.forEach(reindex);
  };
  reindex(root);
  return root;
}

import type { Mark, Node as PMNode } from "prosemirror-model";

export interface Md {
  type: string;
  children?: Md[];
  value?: string;
  [key: string]: unknown;
}

const markNode = (mark: Mark): Md => {
  switch (mark.type.name) {
    case "link":
      return { type: "link", url: mark.attrs.href, title: mark.attrs.title ?? null, children: [] };
    case "em":
      return { type: "emphasis", children: [] };
    case "strong":
      return { type: "strong", children: [] };
    default:
      return { type: "delete", children: [] };
  }
};

export function inlineToMdast(parent: PMNode): Md[] {
  const root: Md = { type: "root", children: [] };
  const stack: { mark: Mark | null; node: Md }[] = [{ mark: null, node: root }];
  const coded = (node: PMNode | null) => !!node?.isText && node.marks.some((mark) => mark.type.name === "code");
  parent.forEach((child, _offset, index) => {
    if (child.type.name === "inline_island" && child.attrs.decoration) return;
    const marks = child.marks.filter((mark) => mark.type.name !== "code");
    let keep = 1;
    while (keep < stack.length && keep - 1 < marks.length && stack[keep]!.mark!.eq(marks[keep - 1]!)) keep++;
    stack.length = keep;
    for (let index = keep - 1; index < marks.length; index++) {
      const node = markNode(marks[index]!);
      stack.at(-1)!.node.children!.push(node);
      stack.push({ mark: marks[index]!, node });
    }
    const target = stack.at(-1)!.node.children!;
    if (child.isText) {
      if (child.marks.some((mark) => mark.type.name === "code")) {
        const value = child.text!;
        const lead = value.trim() && !coded(parent.maybeChild(index - 1)) ? /^\s*/.exec(value)![0] : "";
        const trail = value.trim() && !coded(parent.maybeChild(index + 1)) ? /\s*$/.exec(value)![0] : "";
        if (lead) target.push({ type: "text", value: lead });
        target.push({ type: "inlineCode", value: value.slice(lead.length, value.length - trail.length) });
        if (trail) target.push({ type: "text", value: trail });
      }
      else {
        const last = target.at(-1);
        if (last?.type === "text") last.value += child.text!;
        else target.push({ type: "text", value: child.text });
      }
    } else if (child.type.name === "hard_break") target.push(child.attrs.html ? { type: "nbrIsland", key: child.attrs.html } : { type: "break" });
    else if (child.type.name === "image") target.push({ type: "image", url: child.attrs.src, alt: child.attrs.alt ?? "", title: child.attrs.title ?? null, key: child.attrs.key });
    else if (child.type.name === "inline_island") target.push({ type: "nbrIsland", key: child.attrs.html });
  });
  const edge = (nodes: Md[], side: "start" | "end"): void => {
    const node = side === "start" ? nodes[0] : nodes.at(-1);
    if (!node) return;
    if (node.type === "text") {
      node.value = side === "start" ? node.value!.replace(/^[ \t]+/, "") : node.value!.replace(/[ \t]+$/, "");
      if (!node.value) {
        if (side === "start") nodes.shift();
        else nodes.pop();
        edge(nodes, side);
      }
    } else if (node.children && node.type !== "inlineCode") edge(node.children, side);
  };
  const hoisted = hoistSpaces(root.children!);
  edge(hoisted, "start");
  edge(hoisted, "end");
  return hoisted;
}

const WRAPPERS = new Set(["emphasis", "strong", "delete", "link"]);

function hoistSpaces(nodes: Md[]): Md[] {
  const out: Md[] = [];
  const pushText = (value: string) => {
    const last = out.at(-1);
    if (last?.type === "text") last.value += value;
    else out.push({ type: "text", value });
  };
  for (const node of nodes) {
    if (!WRAPPERS.has(node.type) || !node.children) {
      if (node.type === "text") pushText(node.value ?? "");
      else out.push(node);
      continue;
    }
    const children = hoistSpaces(node.children);
    let lead = "";
    let trail = "";
    const first = children[0];
    if (first?.type === "text") {
      lead = /^\s*/.exec(first.value!)![0];
      first.value = first.value!.slice(lead.length);
      if (!first.value) children.shift();
    }
    const last = children.at(-1);
    if (last?.type === "text") {
      trail = /\s*$/.exec(last.value!)![0];
      last.value = last.value!.slice(0, last.value!.length - trail.length);
      if (!last.value) children.pop();
    }
    if (lead) pushText(lead);
    if (children.length) out.push({ ...node, children });
    if (trail) pushText(trail);
  }
  return out;
}

export function toMdast(node: PMNode): Md {
  const blocks = (parent: PMNode) => {
    const out: Md[] = [];
    parent.forEach((child) => {
      let onlySpace = child.type.name === "paragraph" || child.type.name === "heading";
      child.forEach((inline) => {
        if (!inline.isText || inline.text!.trim()) onlySpace = false;
      });
      if (onlySpace) return;
      out.push(toMdast(child));
    });
    return out;
  };
  switch (node.type.name) {
    case "paragraph":
      return { type: "paragraph", children: inlineToMdast(node) };
    case "heading":
      return { type: "heading", depth: node.attrs.level, children: inlineToMdast(node) };
    case "blockquote":
      return { type: "blockquote", children: blocks(node) };
    case "bullet_list":
    case "ordered_list": {
      const all = blocks(node);
      const filled = all.filter((item) => item.children?.length);
      const items = filled.length ? filled : all;
      const spread = items.some((item) => item.spread);
      return node.type.name === "ordered_list"
        ? { type: "list", ordered: true, start: node.attrs.start, spread, children: items }
        : { type: "list", ordered: false, start: null, spread, children: items };
    }
    case "list_item":
      return { type: "listItem", spread: !node.attrs.tight, checked: node.attrs.checked, children: blocks(node) };
    case "code_block":
      return { type: "code", lang: node.attrs.language || null, meta: node.attrs.meta ?? null, value: node.textContent };
    case "horizontal_rule":
      return { type: "thematicBreak" };
    case "table": {
      const rows: Md[] = [];
      const align: (string | null)[] = [];
      node.forEach((row, _offset, rowIndex) => {
        const cells: Md[] = [];
        row.forEach((cell) => {
          if (rowIndex === 0) align.push(cell.attrs.align ?? null);
          cells.push({ type: "tableCell", children: inlineToMdast(cell) });
        });
        rows.push({ type: "tableRow", children: cells });
      });
      return { type: "table", align, children: rows };
    }
    case "island":
      return { type: "nbrBlockIsland", key: node.attrs.html };
    case "container":
      return { type: "nbrContainer", key: node.attrs.html, children: blocks(node) };
    default:
      return { type: "paragraph", children: inlineToMdast(node) };
  }
}

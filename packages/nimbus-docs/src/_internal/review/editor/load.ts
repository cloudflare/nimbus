import { DOMParser as PMDOMParser, Fragment, type Node as PMNode } from "prosemirror-model";
import { IGNORED, schema } from "./schema.js";

export interface CodeUnit {
  file: number;
  start: number;
  end: number;
  lang: string | null;
  meta: string | null;
  value: string;
}

export interface Loaded {
  doc: PMNode;
  islands: Map<string, Element>;
  regions: Map<string, Element[]>;
  containers: Map<string, { shell: Element; content: Element }>;
  inert: Set<string>;
  parser: PMDOMParser;
}

const INLINE_TAGS = new Set(["A", "EM", "I", "STRONG", "B", "DEL", "S", "CODE", "BR", "IMG", "SPAN"]);
const BLOCK_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "PRE", "HR", "FIGURE", "DIV", "SECTION", "ASIDE", "DETAILS"]);
const PART_TAGS = new Set(["LI", "THEAD", "TBODY", "TR", "TD", "TH"]);
const PART = "data-nbr-part";
const UNSTAMPED = ":is(a, b, br, code, del, em, i, img, s, strong):not([data-nbr], pre *, sup *, [data-nbr-decoration], [data-nbr-decoration] *, .heading-anchor), :is(td, th) > :is(div, p, ul, ol, details):not([data-nbr], [data-nbr-wrapper], [data-nbr-decoration])";
const UNREAD = "[data-nbr-decoration], a[data-footnote-backref], .heading-anchor, input, button";

export const shownText = (node: Node): string =>
  node.nodeType === Node.TEXT_NODE ? (node.textContent ?? "") : node instanceof Element && node.matches(UNREAD) ? "" : [...node.childNodes].map(shownText).join("");

export const editableText = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE)
    return node.previousSibling?.nodeName === "BR" && !node.parentElement?.closest("code") ? (node.textContent ?? "").replace(/^[ \t\r\n\f]+/, "") : (node.textContent ?? "");
  if (!(node instanceof Element) || node.matches(UNREAD)) return "";
  const island = node.tagName === "SUP" || (node.tagName === "SPAN" ? node.attributes.length > 0 : !INLINE_TAGS.has(node.tagName) && !BLOCK_TAGS.has(node.tagName));
  return island ? shownText(node) : [...node.childNodes].map(editableText).join("");
};

let counter = 0;

export const WRAPPER = "data-nbr-wrapper";
const DECORATION = "data-nbr-decoration";
const SLOT = "data-nbr-slot";

const blockIn = (element: Element): Element | undefined => {
  if (!element.hasAttribute(WRAPPER)) return undefined;
  if ([...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())) return undefined;
  const content = [...element.children].filter((child) => !child.hasAttribute(DECORATION));
  if (content.length !== 1) return undefined;
  const inner = content[0]!;
  const block = inner.hasAttribute("data-nbr") ? inner : blockIn(inner);
  return block && BLOCK_TAGS.has(block.tagName) && !block.hasAttribute(WRAPPER) ? block : undefined;
};

export function shellOf(element: Element): { block: Element; shell: string } | undefined {
  const block = blockIn(element);
  if (!block) return undefined;
  const path: number[] = [];
  for (let at: Element = block; at !== element; at = at.parentElement!) path.unshift([...at.parentElement!.children].indexOf(at));
  const template = element.cloneNode(true) as Element;
  const target = path.reduce<Element>((at, index) => at.children[index]!, template);
  const slot = document.createElement("template");
  slot.setAttribute(SLOT, "");
  target.replaceWith(slot);
  return { block, shell: template.outerHTML };
}

const unwrap = (element: Element): Element => blockIn(element) ?? element;

export const outerShell = (block: Element): Element => {
  let at = block;
  while (at.parentElement && blockIn(at.parentElement) === block) at = at.parentElement;
  return at;
};
const nextKey = () => `k${++counter}`;

export function loadDocument(root: Element, codeUnits: CodeUnit[]): Loaded {
  const islands = new Map<string, Element>();
  const containers = new Map<string, { shell: Element; content: Element }>();
  const regions = new Map<string, Element[]>();
  const inert = new Set<string>();

  const locked = (member: Element, boundary: Element) => {
    if (member.hasAttribute(DECORATION)) return true;
    for (let at = member.parentElement; at && at !== boundary; at = at.parentElement)
      if (at.hasAttribute(DECORATION) || (at.hasAttribute(WRAPPER) && blockIn(at) !== member)) return true;
    return false;
  };

  const regionHolders = (element: Element): Element[] => {
    const top = [...element.querySelectorAll("[data-nbr], figure.nb-code-figure")].filter(
      (child) => !child.parentElement?.closest("[data-nbr], figure.nb-code-figure") && BLOCK_TAGS.has(child.tagName) && !PART_TAGS.has(child.tagName) && !locked(child, element),
    );
    const holders: Element[] = [];
    for (const child of top) {
      const holder = outerShell(child).parentElement;
      if (holder && holder !== element && !holders.includes(holder) && !holders.some((other) => other.contains(holder))) holders.push(holder);
    }
    return holders.filter((holder) => !holders.some((other) => other !== holder && holder.contains(other)));
  };
  const usedCode = new Set<CodeUnit>();

  const inlineIsland = (element: HTMLElement) => {
    const key = nextKey();
    islands.set(key, element);
    return { html: element.outerHTML, key };
  };

  const nestedCode = (figure: HTMLElement) => {
    const unit = codeFor(figure);
    if (unit) usedCode.add(unit);
    const value = unit?.value ?? ((figure.querySelector("pre code") ?? figure.querySelector("pre"))?.textContent ?? "").replace(/\n$/, "");
    return { unit, value };
  };

  const parser = new PMDOMParser(schema, [
    ...IGNORED,
    {
      tag: "figure.nb-code-figure",
      node: "code_block",
      priority: 90,
      getAttrs: (dom) => {
        const { unit } = nestedCode(dom as HTMLElement);
        return { language: unit?.lang ?? (dom as HTMLElement).getAttribute("data-nb-lang") ?? "", meta: unit?.meta ?? null, html: (dom as HTMLElement).outerHTML };
      },
      getContent: (dom) => {
        const holder = dom as HTMLElement;
        const value = ((holder.querySelector("pre code") ?? holder.querySelector("pre"))?.textContent ?? "").replace(/\n$/, "");
        return value ? Fragment.from(schema.text(value)) : Fragment.empty;
      },
    },
    { tag: `br[${PART}]`, node: "hard_break", priority: 96, getAttrs: (dom) => ({ html: (dom as HTMLElement).outerHTML }) },
    { tag: `[${PART}]`, node: "inline_island", priority: 95, getAttrs: (dom) => ({ html: inlineIsland(dom as HTMLElement).html }) },
    { tag: "sup", node: "inline_island", getAttrs: (dom) => ({ html: (dom as HTMLElement).outerHTML }) },
    ...PMDOMParser.fromSchema(schema).rules,
    {
      tag: "*",
      priority: 1,
      node: "inline_island",
      getAttrs: (dom) => {
        const element = dom as HTMLElement;
        if (BLOCK_TAGS.has(element.tagName) || (INLINE_TAGS.has(element.tagName) && element.tagName !== "SPAN")) return false;
        if (element.tagName === "SPAN" && !element.attributes.length) return false;
        return { html: inlineIsland(element).html };
      },
    },
  ]);

  const parseStamped = (element: Element): PMNode[] => {
    const holder = document.createElement("div");
    holder.append(element.cloneNode(true));
    holder.querySelectorAll(UNSTAMPED).forEach((element, index) => element.setAttribute(PART, element.tagName === "BR" ? String(index) : ""));
    holder.querySelectorAll("img[data-nbr]").forEach((image, index) => image.setAttribute("data-nbr-image", `${index} ${image.getAttribute("src")}`));
    for (const code of holder.querySelectorAll<HTMLElement>("code")) if (!code.closest("pre")) code.style.whiteSpace = "pre";
    const doc = parser.parse(holder, { topNode: schema.topNodeType.create() });
    const nodes: PMNode[] = [];
    doc.forEach((node) => nodes.push(node));
    return nodes;
  };

  function codeFor(figure: Element): CodeUnit | undefined {
    const [file, , range] = (figure.getAttribute("data-nbr-code") ?? "").split(".");
    const [start, end] = (range ?? "").split("-").map(Number);
    if (!file || start === undefined || end === undefined) return undefined;
    return codeUnits.find((unit) => !usedCode.has(unit) && unit.file === Number(file) && unit.start === start && unit.end === end);
  }

  const stampedDescendants = (element: Element) =>
    [...element.querySelectorAll("[data-nbr]")].filter((child) => !child.parentElement?.closest("[data-nbr]") || child.parentElement.closest("[data-nbr]") === null);

  const contentHolder = (element: Element): Element | undefined => {
    const stamped = stampedDescendants(element).filter((child) => !child.parentElement!.closest("[data-nbr]"));
    const figures = [...element.querySelectorAll("figure.nb-code-figure")];
    const members = [...stamped, ...figures];
    if (!members.length || members.some((member) => locked(member, element) || PART_TAGS.has(member.tagName))) return undefined;
    let holder: Element | null = members[0]!.parentElement;
    while (holder && holder !== element && !members.every((member) => holder!.contains(member))) holder = holder.parentElement;
    if (!holder) return undefined;
    const direct = [...holder.children];
    const covered = members.every((member) => direct.includes(outerShell(member)));
    return covered ? holder : undefined;
  };

  const blocks = (container: Element): PMNode[] => {
    const out: PMNode[] = [];
    for (const element of [...container.children]) {
      const decorated = element.hasAttribute(DECORATION);
      if (element.hasAttribute("data-nbr") && !decorated) {
        const parsed = parseStamped(element);
        if (parsed.every((node) => node.attrs.src)) {
          out.push(...parsed);
          continue;
        }
      }
      const shell = decorated ? undefined : shellOf(element);
      if (shell) {
        const parsed = parseStamped(shell.block);
        if (parsed.length === 1) {
          out.push(parsed[0]!.type.create({ ...parsed[0]!.attrs, shell: shell.shell }, parsed[0]!.content, parsed[0]!.marks));
          continue;
        }
      }
      const marked = decorated || element.hasAttribute(WRAPPER);
      if (element.matches("figure.nb-code-figure") && !marked) {
        const unit = codeFor(element);
        if (unit) {
          usedCode.add(unit);
          const text = unit.value;
          out.push(
            schema.nodes.code_block!.create(
              { language: unit.lang ?? "", meta: unit.meta, html: element.outerHTML, src: `${unit.file}:${unit.start}-${unit.end}` },
              text ? schema.text(text) : undefined,
            ),
          );
          continue;
        }
      }
      if (element.tagName === "HR" && !marked) {
        out.push(schema.nodes.horizontal_rule!.create(parseStamped(element)[0]?.attrs ?? {}));
        continue;
      }
      const holder = !marked && element.querySelector("[data-nbr]") ? contentHolder(element) : undefined;
      if (holder && holder !== element && ![...holder.children].some((child) => unwrap(child).hasAttribute("data-nbr-item"))) {
        const key = nextKey();
        containers.set(key, { shell: element, content: holder });
        const children = blocks(holder);
        out.push(schema.nodes.container!.create({ html: key }, children.length ? Fragment.fromArray(children) : schema.nodes.paragraph!.create()));
        continue;
      }
      const key = nextKey();
      islands.set(key, element);
      if (marked) inert.add(key);
      const holders = marked ? [] : regionHolders(element);
      if (holders.length) regions.set(key, holders);
      out.push(schema.nodes.island!.create({ html: key }));
    }
    return out;
  };

  const children = blocks(root);
  const doc = schema.topNodeType.create(null, children.length ? children : [schema.nodes.paragraph!.create()]);
  return { doc, islands, regions, containers, inert, parser };
}

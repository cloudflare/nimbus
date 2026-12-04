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
  parser: PMDOMParser;
}

const INLINE_TAGS = new Set(["A", "EM", "I", "STRONG", "B", "DEL", "S", "CODE", "BR", "IMG", "SPAN"]);
const BLOCK_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "PRE", "HR", "FIGURE", "DIV", "SECTION", "ASIDE", "DETAILS"]);

let counter = 0;
const nextKey = () => `k${++counter}`;

export function loadDocument(root: Element, codeUnits: CodeUnit[]): Loaded {
  const islands = new Map<string, Element>();
  const containers = new Map<string, { shell: Element; content: Element }>();
  const regions = new Map<string, Element[]>();

  const regionHolders = (element: Element): Element[] => {
    const top = [...element.querySelectorAll("[data-nbr], figure.nb-code-figure")].filter(
      (child) => !child.parentElement?.closest("[data-nbr], figure.nb-code-figure") && BLOCK_TAGS.has(child.tagName),
    );
    const holders: Element[] = [];
    for (const child of top) {
      const holder = child.parentElement?.classList.contains("nb-table-scroll") ? child.parentElement.parentElement : child.parentElement;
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
    const doc = parser.parse(holder, { topNode: schema.topNodeType.create() });
    const nodes: PMNode[] = [];
    doc.forEach((node) => nodes.push(node));
    return nodes;
  };

  const stamps = [...root.querySelectorAll("[data-nbr]")];
  const fileOf = (stamp: Element | undefined) => (stamp ? Number(stamp.getAttribute("data-nbr")!.split(".")[0]) : undefined);
  const filesAround = (figure: Element): (number | undefined)[] => {
    let before: Element | undefined;
    let after: Element | undefined;
    for (const stamp of stamps) {
      if (figure.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_PRECEDING) before = stamp;
      else if (!figure.contains(stamp)) {
        after = stamp;
        break;
      }
    }
    return [fileOf(before), fileOf(after)];
  };
  const strip = (value: string) => value.replace(/\n$/, "");
  const codeText = (figure: Element) => strip((figure.querySelector("pre code") ?? figure.querySelector("pre"))?.textContent ?? "");
  const figuresByText = new Map<string, number>();
  for (const figure of root.querySelectorAll("figure.nb-code-figure")) figuresByText.set(codeText(figure), (figuresByText.get(codeText(figure)) ?? 0) + 1);

  function codeFor(figure: Element): CodeUnit | undefined {
    const text = codeText(figure);
    const all = codeUnits.filter((unit) => strip(unit.value) === text);
    if (all.length !== figuresByText.get(text)) return undefined;
    const free = all.filter((unit) => !usedCode.has(unit));
    const [before, after] = filesAround(figure);
    const files = [...new Set([before, after].filter((file): file is number => file !== undefined))];
    const owners = files.filter((file) => free.some((unit) => unit.file === file));
    return owners.length === 1 ? free.find((unit) => unit.file === owners[0]) : undefined;
  }

  const stampedDescendants = (element: Element) =>
    [...element.querySelectorAll("[data-nbr]")].filter((child) => !child.parentElement?.closest("[data-nbr]") || child.parentElement.closest("[data-nbr]") === null);

  const contentHolder = (element: Element): Element | undefined => {
    const stamped = stampedDescendants(element).filter((child) => !child.parentElement!.closest("[data-nbr]"));
    const figures = [...element.querySelectorAll("figure.nb-code-figure")];
    const members = [...stamped, ...figures];
    if (!members.length) return undefined;
    let holder: Element | null = members[0]!.parentElement;
    while (holder && holder !== element && !members.every((member) => holder!.contains(member))) holder = holder.parentElement;
    if (!holder) return undefined;
    const direct = [...holder.children];
    const covered = members.every((member) => direct.includes(member) || direct.some((child) => child.classList.contains("nb-table-scroll") && child.contains(member)));
    return covered ? holder : undefined;
  };

  const blocks = (container: Element): PMNode[] => {
    const out: PMNode[] = [];
    for (const element of [...container.children]) {
      if (element.matches("[data-nbr], .nb-table-scroll") && (element.hasAttribute("data-nbr") || element.querySelector(":scope > table[data-nbr]"))) {
        const target = element.hasAttribute("data-nbr") ? element : element.querySelector(":scope > table[data-nbr]")!;
        out.push(...parseStamped(target));
        continue;
      }
      if (element.matches("figure.nb-code-figure")) {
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
      if (element.tagName === "HR") {
        out.push(schema.nodes.horizontal_rule!.create(parseStamped(element)[0]?.attrs ?? {}));
        continue;
      }
      const holder = element.querySelector("[data-nbr]") ? contentHolder(element) : undefined;
      if (holder && holder !== element) {
        const key = nextKey();
        containers.set(key, { shell: element, content: holder });
        const children = blocks(holder);
        out.push(schema.nodes.container!.create({ html: key }, children.length ? Fragment.fromArray(children) : schema.nodes.paragraph!.create()));
        continue;
      }
      const key = nextKey();
      islands.set(key, element);
      const holders = regionHolders(element);
      if (holders.length) regions.set(key, holders);
      out.push(schema.nodes.island!.create({ html: key }));
    }
    return out;
  };

  const children = blocks(root);
  const doc = schema.topNodeType.create(null, children.length ? children : [schema.nodes.paragraph!.create()]);
  return { doc, islands, regions, containers, parser };
}

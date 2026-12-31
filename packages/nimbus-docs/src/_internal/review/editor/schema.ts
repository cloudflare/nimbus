import { DOMSerializer, Schema, type DOMOutputSpec, type Node as PMNode } from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";

const src = { src: { default: null as string | null }, uid: { default: null as string | null }, shell: { default: null as string | null } };

const stampOf = (element: HTMLElement) => {
  const stamp = element.getAttribute("data-nbr");
  if (!stamp) return null;
  const [file, , range] = stamp.split(".");
  return `${file}:${range}`;
};

const blockAttrs = (element: HTMLElement) => ({ src: stampOf(element) });

export function shellFrame(shell: string | null): { dom: HTMLElement; slot: Element } | null {
  if (!shell) return null;
  const holder = document.createElement("div");
  holder.innerHTML = shell;
  const dom = holder.firstElementChild as HTMLElement | null;
  const slot = dom?.querySelector("template[data-nbr-slot]");
  if (!dom || !slot) return null;
  for (const element of dom.querySelectorAll("*")) if (!element.contains(slot)) element.setAttribute("contenteditable", "false");
  return { dom, slot };
}

const shelled = (node: PMNode, spec: DOMOutputSpec): DOMOutputSpec => {
  const frame = shellFrame(node.attrs.shell as string | null);
  if (!frame) return spec;
  const rendered = DOMSerializer.renderSpec(document, spec);
  frame.slot.replaceWith(rendered.dom);
  return { dom: frame.dom, contentDOM: rendered.contentDOM };
};

const tables = tableNodes({
  tableGroup: "block",
  cellContent: "inline*",
  cellAttributes: {
    align: {
      default: null,
      getFromDOM: (dom) => (dom as HTMLElement).getAttribute("align") ?? ((dom as HTMLElement).style.textAlign || null),
      setDOMAttr: (value, attrs) => {
        if (value) attrs.align = value;
      },
    },
    src: {
      default: null,
      getFromDOM: (dom) => stampOf(dom as HTMLElement),
      setDOMAttr: () => {},
    },
  },
});

export const SAFE_HREF = /^(https?:\/\/|mailto:|\/|#|\.{1,2}\/|(?![a-z][a-z0-9+.-]*:)[^\s]+$)/i;

export const IGNORED = [
  {
    tag: "[data-nbr-decoration], a[data-footnote-backref], script, style, template",
    node: "inline_island",
    priority: 100,
    getAttrs: (dom: HTMLElement | string) => ({ html: (dom as HTMLElement).outerHTML, decoration: true }),
  },
  { tag: ".heading-anchor", ignore: true },
  { tag: "input[type=checkbox]", ignore: true },
  { tag: "button", ignore: true },
];

export const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "inline*",
      attrs: { ...src },
      parseDOM: [{ tag: "p", getAttrs: (dom) => blockAttrs(dom as HTMLElement) }],
      toDOM: (node: PMNode): DOMOutputSpec => shelled(node, ["p", 0]),
    },
    heading: {
      group: "block",
      content: "inline*",
      defining: true,
      attrs: { level: { default: 2 }, id: { default: null as string | null }, ...src },
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
        tag: `h${level}`,
        getAttrs: (dom: HTMLElement) => ({ level, id: dom.id || null, ...blockAttrs(dom) }),
      })),
      toDOM: (node: PMNode): DOMOutputSpec =>
        shelled(node, [`h${node.attrs.level}`, { ...(node.attrs.id ? { id: node.attrs.id } : {}), "data-heading-anchor-ready": "true" }, 0]),
    },
    blockquote: {
      group: "block",
      content: "block+",
      defining: true,
      attrs: { ...src },
      parseDOM: [{ tag: "blockquote", getAttrs: (dom) => blockAttrs(dom as HTMLElement) }],
      toDOM: (node: PMNode): DOMOutputSpec => shelled(node, ["blockquote", 0]),
    },
    bullet_list: {
      group: "block",
      content: "list_item+",
      attrs: { ...src },
      parseDOM: [{ tag: "ul", getAttrs: (dom) => blockAttrs(dom as HTMLElement) }],
      toDOM: (node: PMNode): DOMOutputSpec => shelled(node, ["ul", 0]),
    },
    ordered_list: {
      group: "block",
      content: "list_item+",
      attrs: { start: { default: 1 }, ...src },
      parseDOM: [
        {
          tag: "ol",
          getAttrs: (dom) => ({ start: (dom as HTMLElement).hasAttribute("start") ? Number((dom as HTMLElement).getAttribute("start")) : 1, ...blockAttrs(dom as HTMLElement) }),
        },
      ],
      toDOM: (node: PMNode): DOMOutputSpec => shelled(node, ["ol", node.attrs.start === 1 ? {} : { start: node.attrs.start }, 0]),
    },
    list_item: {
      content: "paragraph block*",
      defining: true,
      attrs: { tight: { default: true }, checked: { default: null as boolean | null }, ...src },
      parseDOM: [
        {
          tag: "li",
          getAttrs: (dom) => {
            const element = dom as HTMLElement;
            const box = element.querySelector(":scope > input[type=checkbox], :scope > p > input[type=checkbox]") as HTMLInputElement | null;
            return { tight: !element.querySelector(":scope > p"), checked: box ? box.checked : null, ...blockAttrs(element) };
          },
        },
      ],
      toDOM: (node: PMNode): DOMOutputSpec => ["li", node.attrs.tight ? { "data-nbr-tight": "" } : {}, 0],
    },
    code_block: {
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      defining: true,
      attrs: { language: { default: "" }, meta: { default: null as string | null }, html: { default: null as string | null }, ...src },
      parseDOM: [
        {
          tag: "pre",
          preserveWhitespace: "full",
          getAttrs: (dom) => {
            const element = dom as HTMLElement;
            const source = `${element.className} ${element.querySelector("code")?.className ?? ""} ${element.getAttribute("data-language") ?? ""}`;
            const language = /(?:language-|lang-)([\w+#.-]+)/.exec(source)?.[1] ?? element.getAttribute("data-language") ?? "";
            return { language };
          },
        },
      ],
      toDOM: (node: PMNode): DOMOutputSpec => [
        "figure",
        { class: "nb-code-figure", "data-nb-lang": node.attrs.language || "text" },
        ["pre", { class: "astro-code", "data-nb-lang": node.attrs.language || "text" }, ["code", 0]],
      ],
    },
    horizontal_rule: {
      group: "block",
      attrs: { ...src },
      parseDOM: [{ tag: "hr", getAttrs: (dom) => blockAttrs(dom as HTMLElement) }],
      toDOM: (node: PMNode): DOMOutputSpec => shelled(node, ["hr"]),
    },
    island: {
      group: "block",
      atom: true,
      selectable: true,
      draggable: false,
      attrs: { html: { default: "" }, ...src },
      toDOM: (node: PMNode): DOMOutputSpec => ["div", { "data-nbr-island": "", "data-html": node.attrs.html }],
    },
    container: {
      group: "block",
      content: "block*",
      defining: true,
      isolating: true,
      attrs: { html: { default: "" }, ...src },
      toDOM: (): DOMOutputSpec => ["div", { "data-nbr-container": "" }, 0],
    },
    ...tables,
    table: {
      ...tables.table,
      attrs: { ...src },
      parseDOM: [{ tag: "table", getAttrs: (dom) => blockAttrs(dom as HTMLElement) }],
      toDOM: (): DOMOutputSpec => ["div", { class: "nb-table-scroll" }, ["table", ["tbody", 0]]],
    },
    text: { group: "inline" },
    hard_break: {
      inline: true,
      group: "inline",
      selectable: false,
      attrs: { html: { default: null } },
      parseDOM: [{ tag: "br" }],
      toDOM: (): DOMOutputSpec => ["br"],
    },
    image: {
      inline: true,
      group: "inline",
      draggable: false,
      attrs: { src: { default: "" }, alt: { default: null as string | null }, title: { default: null as string | null }, key: { default: null as string | null } },
      parseDOM: [
        {
          tag: "img[src]",
          getAttrs: (dom) => ({
            src: (dom as HTMLElement).getAttribute("src"),
            alt: (dom as HTMLElement).getAttribute("alt"),
            title: (dom as HTMLElement).getAttribute("title"),
            key: (dom as HTMLElement).getAttribute("data-nbr-image"),
          }),
        },
      ],
      toDOM: (node: PMNode): DOMOutputSpec => ["img", { src: node.attrs.src, alt: node.attrs.alt, title: node.attrs.title }],
    },
    inline_island: {
      inline: true,
      group: "inline",
      atom: true,
      selectable: false,
      attrs: { html: { default: "" }, decoration: { default: false } },
      toDOM: (node: PMNode): DOMOutputSpec => ["span", { "data-nbr-inline-island": "", "data-html": node.attrs.html }],
    },
  },
  marks: {
    link: {
      attrs: { href: { default: "" }, title: { default: null as string | null }, extra: { default: null as string | null } },
      inclusive: false,
      parseDOM: [
        {
          tag: "a[href]",
          getAttrs: (dom) => {
            const element = dom as HTMLElement;
            const href = (element.getAttribute("href") ?? "").trim();
            if (/[\u0000-\u001f\u007f]/.test(href) || !SAFE_HREF.test(href)) return false;
            const extra = Object.fromEntries(
              [...element.attributes]
                .filter((attribute) => ["class", "rel", "target"].includes(attribute.name) || attribute.name.startsWith("aria-"))
                .map((attribute) => [attribute.name, attribute.value]),
            );
            return { href, title: element.getAttribute("title"), extra: Object.keys(extra).length ? JSON.stringify(extra) : null };
          },
        },
      ],
      toDOM: (mark): DOMOutputSpec => ["a", { ...(mark.attrs.extra ? JSON.parse(mark.attrs.extra) : {}), "data-astro-prefetch": "false", href: mark.attrs.href, title: mark.attrs.title }, 0],
    },
    em: {
      parseDOM: [{ tag: "em" }, { tag: "i" }],
      toDOM: (): DOMOutputSpec => ["em", 0],
    },
    strong: {
      parseDOM: [{ tag: "strong" }, { tag: "b" }],
      toDOM: (): DOMOutputSpec => ["strong", 0],
    },
    strike: {
      parseDOM: [{ tag: "del" }, { tag: "s" }],
      toDOM: (): DOMOutputSpec => ["del", 0],
    },
    code: {
      inclusive: false,
      parseDOM: [{ tag: "code" }],
      toDOM: (): DOMOutputSpec => ["code", 0],
    },
  },
});

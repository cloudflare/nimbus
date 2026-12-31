import type { Node as PMNode, Mark as PMMark, MarkType, NodeType, ResolvedPos } from "prosemirror-model";
import { AllSelection, EditorState, NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type SelectionBookmark, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView, type NodeView } from "prosemirror-view";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, chainCommands, exitCode, lift, setBlockType, splitBlock, toggleMark, wrapIn } from "prosemirror-commands";
import { history, redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from "prosemirror-inputrules";
import { liftListItem, sinkListItem, splitListItem, wrapInList } from "prosemirror-schema-list";
import { addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, CellSelection, deleteColumn, deleteRow, TableMap, tableEditing } from "prosemirror-tables";
import { dropCursor } from "prosemirror-dropcursor";
import { DOMSerializer, Fragment, DOMParser as PMDOMParser, Slice } from "prosemirror-model";
import { IGNORED, schema, shellFrame } from "./schema.js";

const OPAQUE = new Set(["island", "inline_island", "container"]);
const clipboardParser = new PMDOMParser(schema, [
  { tag: "[data-nbr-decoration], a[data-footnote-backref]", ignore: true, priority: 100 },
  ...IGNORED.filter((rule) => !("node" in rule)),
  { tag: "img", ignore: true },
  { tag: 'b[style*="font-weight:normal"], b[style*="font-weight: normal"], b[id^="docs-internal-guid"]', skip: true, priority: 100 },
  { style: "font-weight", mark: "strong", getAttrs: (value: string) => /^(bold|bolder|[6-9]\d\d)$/.test(value.trim()) && null },
  { style: "font-style", mark: "em", getAttrs: (value: string) => value.trim() === "italic" && null },
  { style: "text-decoration", mark: "strike", getAttrs: (value: string) => value.includes("line-through") && null },
  ...PMDOMParser.fromSchema(schema).rules.filter((rule) => !("node" in rule && rule.node && OPAQUE.has(rule.node))),
]);
const MARKDOWN_HINT = /(^|\n)\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|~~~)|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)/;

const withoutShells = (fragment: Fragment, dropped?: ReadonlySet<string>): Fragment => {
  const kept: PMNode[] = [];
  fragment.forEach((node) => {
    if (dropped?.has(node.type.name)) return;
    const attrs = node.attrs.shell ? { ...node.attrs, shell: null } : node.attrs;
    kept.push(node.isLeaf && attrs === node.attrs ? node : node.type.create(attrs, withoutShells(node.content, dropped), node.marks));
  });
  return Fragment.from(kept);
};
const trimCode = (fragment: Fragment): Fragment => {
  const kept: PMNode[] = [];
  fragment.forEach((node) => {
    const trimmed = node.textContent.replace(/\n+$/, "");
    if (node.type === schema.nodes.code_block && trimmed !== node.textContent) kept.push(node.type.create(node.attrs, trimmed ? schema.text(trimmed) : null));
    else kept.push(node.isLeaf ? node : node.copy(trimCode(node.content)));
  });
  return Fragment.from(kept);
};

const isEmptyParagraph = (node: PMNode) => {
  if (node.type !== schema.nodes.paragraph && node.type !== schema.nodes.heading) return false;
  let blank = true;
  node.forEach((child) => {
    if (child.isText ? child.text!.trim() : !child.attrs.decoration) blank = false;
  });
  return blank;
};
const MAPPED_TYPES = new Set(["island", "container"]);
import type { Shift as SaveResult } from "../apply.js";
import { PLACEHOLDERS } from "../registry.js";
import { createFields, takeTurn } from "./fields.js";
import { awayFromInert } from "./inert.js";
import { clearSlash } from "./slash.js";
import { editableText, loadDocument, shownText, type CodeUnit, type Loaded } from "./load.js";
import { toMdast, type Md } from "./mdast.js";

type Post = (action: string, body?: Record<string, unknown>) => Promise<Record<string, unknown> & { status: string }>;

export interface EditorOptions {
  root: HTMLElement;
  post: Post;
  toast: (message: string, sticky?: boolean) => void;
  onSaved?: () => void;
  onMerged?: () => void;
  carry?: (root: Element) => () => void;
  units?: CodeUnit[];
  bus?: Bus;
  region?: boolean;
}

export interface ReviewEditor {
  destroy(): void;
  flush(): Promise<void>;
  reload(html: string, since?: number): Promise<boolean>;
  latest(): Promise<Document | null>;
  edits(): number;
  pending(): boolean;
  busy(): boolean;
  files(): number[];
  revision(file: number): string | undefined;
  headings(): string[];
  headingTexts(headings: Element[]): string[];
  syncHeadingIds(ids: (string | null)[]): void;
  root(): HTMLElement;
  attachProps(): Promise<void>;
}

const N = schema.nodes;
const M = schema.marks;

const STYLE = `
.nbr-pm { outline: none; white-space: pre-wrap; word-wrap: break-word; font-variant-ligatures: inherit; }
.nbr-pm [data-nbr-island], .nbr-pm [data-nbr-shell], .nbr-pm [data-nbr-inline-island] { white-space: normal; }
.nbr-pm [data-nbr-content] { white-space: pre-wrap; }
.nbr-pm li[data-nbr-tight] > p { margin-top: 0; margin-bottom: 0; }
.nbr-pm:focus .ProseMirror-selectednode, .nbr-pm:focus [data-nbr-picked] { outline: 2px solid var(--nb-ring, #2563eb); outline-offset: 2px; border-radius: 4px; }
.nbr-pm .ProseMirror-gapcursor { display: none; pointer-events: none; position: absolute; }
.nbr-pm .ProseMirror-gapcursor:after { content: ""; display: block; position: absolute; top: -2px; width: 20px; border-top: 1px solid currentColor; animation: nbr-blink 1.1s steps(2, start) infinite; }
.nbr-pm.ProseMirror-focused .ProseMirror-gapcursor { display: block; }
@keyframes nbr-blink { to { visibility: hidden; } }
.nbr-pm [data-nbr-placeholder]::before { content: attr(data-nbr-placeholder); color: var(--nb-muted-foreground, #999); pointer-events: none; position: absolute; }
.nbr-pm figure.nb-code-figure pre code { white-space: pre; }
.nbr-pm pre[data-nbr-layered] { display: grid; }
.nbr-pm pre[data-nbr-layered] > code { grid-area: 1 / 1; }
.nbr-pm pre[data-nbr-layered] > code:not([data-nbr-code-layer]), .nbr-pm pre[data-nbr-layered] > code:not([data-nbr-code-layer]) * { color: transparent !important; caret-color: var(--nb-foreground, currentColor); }
.nbr-pm [data-nbr-code-layer] { pointer-events: none; user-select: none; }
.nbr-pm [contenteditable="false"] { caret-color: transparent; }
html[data-nbr-inserting], html[data-nbr-inserting] * { cursor: progress !important; }
.nbr-pm [contenteditable="false"] [contenteditable="true"], .nbr-pm [contenteditable="false"] [contenteditable="plaintext-only"] { caret-color: auto; }
.nbr-pm pre:not([data-nbr-layered]) > [data-nbr-code-layer] { display: none; }
.nbr-pm.ProseMirror-hideselection *::selection { background: transparent; color: currentColor; }
.nbr-pm.ProseMirror-hideselection { caret-color: transparent; }
.nbr-pm img.ProseMirror-separator { display: inline !important; border: none !important; margin: 0 !important; width: 0 !important; height: 0 !important; }
.nbr-pm br.ProseMirror-trailingBreak { display: inline; }
.nbr-pm [draggable][contenteditable=false] { user-select: text; }
.nbr-toolbar2, .nbr-menu2 {
  position: absolute; z-index: 2147483001; display: flex; gap: 2px; padding: 4px;
  background: var(--nb-popover, var(--nb-card, #fff)); color: var(--nb-popover-foreground, var(--nb-foreground, #111));
  border: 1px solid var(--nb-border, #e5e5e5); border-radius: 8px; box-shadow: 0 6px 24px rgb(0 0 0 / 0.12);
  font: 500 13px/1 var(--nb-font-sans, system-ui, sans-serif);
}
.nbr-toolbar2 button, .nbr-menu2 button {
  all: unset; cursor: pointer; padding: 6px 8px; border-radius: 6px; display: flex; align-items: center; gap: 8px; white-space: nowrap;
}
.nbr-toolbar2 button:hover, .nbr-toolbar2 button[aria-pressed="true"] { background: var(--nb-muted, #f2f2f2); }
.nbr-table-add { position: absolute; z-index: 2147483000; display: flex; align-items: center; justify-content: center; margin: 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--nb-muted-foreground, #8a8a8a); font: 500 14px/1 system-ui, sans-serif; cursor: pointer; transition: background-color 120ms ease-out, color 120ms ease-out; }
.nbr-table-add:hover { background: var(--nb-muted, #f2f2f2); color: var(--nb-foreground, #111); }
.nbr-table-add[hidden] { display: none; }
.nbr-pm :is([data-nbr-table]:hover, [data-nbr-caret] [data-nbr-table], [data-nbr-table][data-nbr-caret]) :is(td, th) + :is(td, th) { box-shadow: inset 1px 0 0 var(--nb-border, #e5e5e5); }
.nbr-pm [data-nbr-table] th[data-nbr-blank] { min-width: 7rem; }
.nbr-table-handle { position: absolute; z-index: 2147483000; display: flex; align-items: center; justify-content: center; margin: 0; padding: 0; border: 1px solid var(--nb-border, #e5e5e5); border-radius: 4px; background: var(--nb-background, #fff); color: var(--nb-muted-foreground, #8a8a8a); cursor: pointer; }
.nbr-table-handle:hover, .nbr-table-handle[aria-expanded="true"] { background: var(--nb-muted, #f2f2f2); color: var(--nb-foreground, #111); }
.nbr-table-handle[data-axis="column"] { width: 24px; height: 12px; }
.nbr-table-handle[data-axis="column"] svg { transform: rotate(90deg); }
.nbr-table-handle[data-axis="row"] { width: 12px; height: 24px; }
.nbr-table-handle[hidden], .nbr-table-pick[hidden] { display: none; }
.nbr-table-pick { position: absolute; z-index: 2147482999; box-sizing: border-box; border: 2px solid var(--nb-ring, #2563eb); border-radius: 3px; background: color-mix(in srgb, var(--nb-ring, #2563eb) 8%, transparent); pointer-events: none; }
.nbr-menu2.nbr-table-menu { min-width: 150px; }
.nbr-grip { position: absolute; z-index: 2147483000; display: flex; align-items: center; justify-content: center; width: 20px; height: 24px; margin: 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--nb-muted-foreground, #8a8a8a); cursor: pointer; }
.nbr-grip:hover { background: var(--nb-muted, #f2f2f2); color: var(--nb-foreground, #111); }
.nbr-grip[hidden] { display: none; }
.nbr-grip svg { max-width: 100%; }
.nbr-grip { cursor: grab; touch-action: none; }
.nbr-pm [data-nbr-lifted] { opacity: 0.35; }
html[data-nbr-dragging], html[data-nbr-dragging] * { cursor: grabbing !important; user-select: none !important; }
.nbr-bin { cursor: pointer; }
.nbr-drop { position: absolute; z-index: 2147483002; height: 2px; margin-top: -1px; border-radius: 1px; background: var(--nb-primary, #2563eb); pointer-events: none; }
.nbr-drop[hidden] { display: none; }
.nbr-ghost { position: fixed; left: 0; top: 0; z-index: 2147483001; box-sizing: border-box; margin: 0 !important; padding: 6px 12px !important; border: 1px solid var(--nb-border, #e5e5e5); border-radius: 8px; background: var(--nb-card, #fff); box-shadow: 0 8px 24px rgb(0 0 0 / 0.12); opacity: 0.94; pointer-events: none; overflow: hidden; max-height: 40vh; }
.nbr-ghost > * { margin-top: 0 !important; margin-bottom: 0 !important; }
.nbr-toolbar2 input { all: unset; min-width: 220px; padding: 6px 8px; font: inherit; }
.nbr-toolbar2 button.nbr-href { display: block; max-width: 320px; overflow: hidden; text-overflow: ellipsis; font-weight: 400; }
.nbr-toolbar2[hidden], .nbr-toolbar2 [hidden], .nbr-menu2[hidden] { display: none; }
[data-nbr-gone] { display: none !important; }
html[data-nbr-still] *, html[data-nbr-still] *::before, html[data-nbr-still] *::after { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .nbr-pm .ProseMirror-gapcursor:after { animation: none; } .nbr-table-add { transition: none; } }
.nbr-live { position: fixed; left: 0; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[data-nbr-preview="typed"] > span { box-shadow: 1px 0 currentColor; }
.nbr-menu2 { flex-direction: column; min-width: 220px; max-height: 320px; overflow: auto; }
.nbr-menu2 button[aria-selected="true"] { background: var(--nb-muted, #f2f2f2); }
.nbr-prop-input { z-index: 2147483001; box-sizing: border-box; margin: 0; border: 0; outline: none; box-shadow: none; }
[data-nbr-prop]:focus, [data-nbr-prop]:focus-visible, .nbr-prop-input:focus, .nbr-prop-input:focus-visible { outline: none !important; box-shadow: none !important; }
.nbr-menu2 .nbr-syntax { margin-left: auto; padding-left: 16px; color: var(--nb-muted-foreground, #888); font-family: var(--nb-font-mono, ui-monospace, monospace); font-size: 11px; letter-spacing: 0.02em; }
.nbr-menu2 .nbr-glyph { width: 24px; text-align: center; color: var(--nb-muted-foreground, #777); font-family: var(--nb-font-mono, ui-monospace, monospace); font-size: 12px; }
`;

class BlockSelection extends Selection {
  constructor($pos: ResolvedPos) {
    super($pos, $pos.node(0).resolve($pos.pos + $pos.nodeAfter!.nodeSize));
  }
  get node() {
    return this.$from.nodeAfter!;
  }
  map(doc: PMNode, mapping: Parameters<Selection["map"]>[1]): Selection {
    const { deleted, pos } = mapping.mapResult(this.anchor);
    const $pos = doc.resolve(pos);
    return deleted || $pos.depth !== 0 || !$pos.nodeAfter ? Selection.near($pos) : new BlockSelection($pos);
  }
  eq(other: Selection) {
    return other instanceof BlockSelection && other.anchor === this.anchor;
  }
  toJSON() {
    return { type: "nbr-block", anchor: this.anchor };
  }
  override getBookmark() {
    return TextSelection.between(this.$anchor, this.$head).getBookmark();
  }
  static override fromJSON(doc: PMNode, json: { anchor: number }) {
    return new BlockSelection(doc.resolve(json.anchor));
  }
}
BlockSelection.prototype.visible = false;
Selection.jsonID("nbr-block", BlockSelection);

const liftedKey = new PluginKey<number | null>("nbr-lifted");
const pickedBlock = new Plugin<number | null>({
  key: liftedKey,
  state: {
    init: () => null,
    apply(tr, lifted) {
      const next = tr.getMeta(liftedKey) as number | null | undefined;
      if (next !== undefined) return next;
      return lifted === null ? null : tr.mapping.map(lifted, -1);
    },
  },
  props: {
    decorations(state) {
      const { doc, selection } = state;
      const lifted = liftedKey.getState(state);
      const node = lifted === null || lifted === undefined ? null : doc.nodeAt(lifted);
      const marks = [
        ...(selection instanceof BlockSelection ? [Decoration.node(selection.from, selection.to, { "data-nbr-picked": "" })] : []),
        ...(node ? [Decoration.node(lifted!, lifted! + node.nodeSize, { "data-nbr-lifted": "" })] : []),
      ];
      return marks.length ? DecorationSet.create(doc, marks) : null;
    },
  },
});

let uidCounter = 0;
const freshUid = () => `u${Date.now().toString(36)}${(++uidCounter).toString(36)}`;

const merges = (node: PMNode) => node.type === N.bullet_list || node.type === N.ordered_list || node.type === N.blockquote;

const isBlank = (node: PMNode): boolean => {
  if (isEmptyParagraph(node)) return true;
  if (!merges(node) && node.type !== N.list_item) return false;
  let blank = true;
  node.forEach((child) => {
    if (!isBlank(child)) blank = false;
  });
  return blank;
};

function mergeGaps(doc: PMNode): [number, number][] {
  const found: [number, number][] = [];
  const scan = (parent: PMNode, offset: number) => {
    let before: PMNode | null = null;
    let from = -1;
    parent.forEach((child, childOffset) => {
      const pos = offset + childOffset;
      if (before && isBlank(child)) {
        if (from < 0) from = pos;
      } else if (merges(child)) {
        if (before?.type === child.type && from >= 0) found.push([from, pos]);
        before = child;
        from = -1;
      } else before = null;
      if (child.type === N.container) scan(child, pos + 1);
    });
  };
  scan(doc, 0);
  return found;
}

const gapPlugin = new Plugin({
  appendTransaction(transactions, _old, state) {
    if (pressing || transactions.some((tr) => tr.getMeta("history$") || tr.getMeta("nbr-sync"))) return null;
    const { from, to } = state.selection;
    const open = mergeGaps(state.doc).filter(([start, end]) => from < start || to > end);
    if (!open.length) return null;
    const tr = state.tr;
    for (const [start, end] of open.reverse()) tr.delete(start, end);
    return tr;
  },
});

type Caret = { before?: SelectionBookmark; after?: SelectionBookmark };

function placeCaret(tr: Transaction, bookmark: SelectionBookmark) {
  try {
    tr.setSelection(bookmark.resolve(tr.doc));
  } catch {
    return;
  }
}

const sameSize = (tr: Transaction) =>
  tr.mapping.maps.every((map) => {
    let same = true;
    map.forEach((oldStart, oldEnd, newStart, newEnd) => {
      if (oldEnd - oldStart !== newEnd - newStart) same = false;
    });
    return same;
  });

const neighbours = (doc: PMNode) => {
  const pairs = new Set<string>();
  const scan = (parent: PMNode) => {
    let previous: PMNode | null = null;
    parent.forEach((child) => {
      if (previous?.type === child.type && merges(child)) pairs.add(`${previous.attrs.uid} ${child.attrs.uid}`);
      if (child.type === N.container) scan(child);
      previous = child;
    });
  };
  scan(doc);
  return pairs;
};

const uidKey = new PluginKey("nbr-uid");
const uidPlugin = new Plugin({
  key: uidKey,
  appendTransaction(transactions, old, state) {
    if (!transactions.some((tr) => tr.docChanged)) return null;
    const apart = neighbours(old.doc);
    const joined = state.tr;
    const seam = (parent: PMNode, offset: number) => {
      let previous: PMNode | null = null;
      parent.forEach((child, childOffset) => {
        const pos = offset + childOffset;
        if (previous?.type === child.type && merges(child) && !apart.has(`${previous.attrs.uid} ${child.attrs.uid}`)) {
          const joinAt = joined.mapping.map(pos);
          if (joined.doc.resolve(joinAt).nodeBefore?.type === child.type) joined.join(joinAt);
        }
        if (child.type === N.container) seam(child, pos + 1);
        previous = child;
      });
    };
    seam(state.doc, 0);
    if (joined.docChanged) return joined;
    const tr = state.tr;
    const keeper = new Map<string, { size: number; pos: number }>();
    const collect = (parent: PMNode, offset: number) =>
      parent.forEach((child, childOffset) => {
        const pos = offset + childOffset;
        const uid = child.type.spec.attrs?.uid ? (child.attrs.uid as string | null) : null;
        if (uid) {
          const best = keeper.get(uid);
          if (!best || child.content.size > best.size) keeper.set(uid, { size: child.content.size, pos });
        }
        if (child.type === N.container) collect(child, pos + 1);
      });
    collect(state.doc, 0);
    let changed = false;
    const visit = (parent: PMNode, offset: number) => {
      parent.forEach((child, childOffset) => {
        const pos = offset + childOffset;
        if (child.type.spec.attrs?.uid) {
          const uid = child.attrs.uid as string | null;
          if (!uid || keeper.get(uid)!.pos !== pos) {
            tr.setNodeMarkup(pos, null, { ...child.attrs, uid: freshUid(), src: uid ? null : child.attrs.src, ...(uid && "shell" in child.attrs ? { shell: null } : {}) });
            changed = true;
          }
        }
        if (child.type === N.container) visit(child, pos + 1);
      });
    };
    visit(state.doc, 0);
    return changed ? tr.setMeta("addToHistory", false) : null;
  },
});

function highlightTokens(html: string | null, text: string): { from: number; to: number; className: string }[] {
  if (!html) return [];
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const code = holder.querySelector("pre code") ?? holder.querySelector("pre");
  if (!code) return [];
  const tokens: { from: number; to: number; className: string }[] = [];
  let offset = 0;
  let rendered = "";
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? "";
    const className = (node.parentElement?.closest("span:not(.line)") as HTMLElement | null)?.className;
    if (className && value) tokens.push({ from: offset, to: offset + value.length, className });
    offset += value.length;
    rendered += value;
  }
  return rendered.replace(/\n$/, "") === text.replace(/\n$/, "") ? tokens : [];
}

const blankHeaders = (doc: PMNode) => {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type !== N.table_row) return !node.isTextblock;
    let labelled = false;
    node.forEach((cell) => (labelled ||= cell.type === N.table_header && cell.content.size > 0));
    if (labelled)
      node.forEach((cell, offset) => {
        if (cell.type === N.table_header && !cell.content.size) decorations.push(Decoration.node(pos + 1 + offset, pos + 1 + offset + cell.nodeSize, { "data-nbr-blank": "" }));
      });
    return false;
  });
  return DecorationSet.create(doc, decorations);
};
const blankHeaderKey = new PluginKey<DecorationSet>("nbr-blank-headers");
const blankHeaderPlugin = new Plugin<DecorationSet>({
  key: blankHeaderKey,
  state: { init: (_config, state) => blankHeaders(state.doc), apply: (tr, set) => (tr.docChanged ? blankHeaders(tr.doc) : set) },
  props: { decorations: (state): DecorationSet | undefined => blankHeaderKey.getState(state) },
});

const highlightKey = new PluginKey<DecorationSet>("nbr-highlight");
const highlightPlugin = new Plugin<DecorationSet>({
  key: highlightKey,
  state: {
    init(_config, state) {
      const decorations: Decoration[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type !== N.code_block) return true;
        for (const token of highlightTokens(node.attrs.html, node.textContent))
          decorations.push(Decoration.inline(pos + 1 + token.from, pos + 1 + token.to, { class: token.className }, { className: token.className }));
        return false;
      });
      return DecorationSet.create(state.doc, decorations);
    },
    apply(tr, set) {
      const mapped = set.map(tr.mapping, tr.doc);
      const carried = tr.getMeta(highlightKey) as Decoration[] | undefined;
      return carried?.length ? mapped.add(tr.doc, carried) : mapped;
    },
  },
  props: {
    decorations(state) {
      return highlightKey.getState(state);
    },
  },
});

const atomKeys = (doc: PMNode) => {
  const keys: string[] = [];
  doc.descendants((node) => {
    if (node.type === N.island || node.type === N.container) keys.push(node.attrs.html);
    return node.type === N.container || node.type.name === "doc";
  });
  return keys;
};

const dropsAtoms = (state: EditorState, tr: Transaction) => {
  const after = new Set(atomKeys(tr.doc));
  return !atomKeys(state.doc).every((key) => after.has(key));
};

const collapseIfCovering = (view: EditorView): boolean => {
  const { state } = view;
  if (state.selection.empty || !dropsAtoms(state, state.tr.deleteSelection())) return false;
  view.dispatch(state.tr.setSelection(Selection.near(state.selection.$from)));
  return true;
};

const keepCovered: Command = (_state, _dispatch, view) => (view ? collapseIfCovering(view) : false);

const keepCode: Command = ({ selection: { $from, empty } }) => empty && $from.parent.type === N.code_block && $from.parentOffset === 0 && $from.parent.content.size > 0;

const exitContainer: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== N.paragraph || $from.parent.content.size || $from.depth < 2) return false;
  const container = $from.node(-1);
  if (container.type !== N.container || $from.index(-1) !== container.childCount - 1 || container.childCount < 2) return false;
  if (dispatch) {
    const tr = state.tr.delete($from.before(), $from.after());
    const after = tr.mapping.map($from.after(-1));
    tr.insert(after, N.paragraph!.create());
    dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  }
  return true;
};

const enterCovered: Command = (_state, _dispatch, view) => {
  if (!view || !collapseIfCovering(view)) return false;
  splitBlock(view.state, view.dispatch);
  return true;
};

const topPos = (doc: PMNode, index: number) => {
  if (index < 0 || index >= doc.childCount) return -1;
  let pos = 0;
  for (let child = 0; child < index; child++) pos += doc.child(child).nodeSize;
  return pos;
};

const wholeBlock = (selection: Selection) =>
  selection.$from.depth === 0 &&
  (selection instanceof BlockSelection || (selection instanceof NodeSelection && (selection.node.type === N.island || selection.node.type === N.container)));

function keepComponents(onBlocked: (typed: string) => void) {
  return new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        if (wholeBlock(view.state.selection)) return true;
        if (from === to || !dropsAtoms(view.state, view.state.tr.insertText(text, from, to))) return false;
        const tr = view.state.tr.setSelection(Selection.near(view.state.doc.resolve(from)));
        view.dispatch(tr.insertText(text).scrollIntoView());
        return true;
      },
    },
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta("nbr-sync") || tr.getMeta("history$")) return true;
      const after = new Set(atomKeys(tr.doc));
      if (atomKeys(state.doc).every((key) => after.has(key))) return true;
      const step = tr.steps.length === 1 ? (tr.steps[0] as unknown as { slice?: Slice }) : undefined;
      const inline = step?.slice && step.slice.content.childCount === 1 && step.slice.content.firstChild!.isText;
      onBlocked(inline ? step!.slice!.content.firstChild!.text! : "");
      return false;
    },
  });
}

const inCell = (state: EditorState) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === N.table_cell || $from.node(depth).type === N.table_header) return depth;
  return 0;
};

const cellStep =
  (direction: 1 | -1): Command =>
  (state, dispatch) => {
    const depth = inCell(state);
    if (!depth) return false;
    const $from = state.selection.$from;
    const tableDepth = depth - 2;
    const table = $from.node(tableDepth);
    const tableStart = $from.start(tableDepth);
    const cells: { from: number; to: number }[] = [];
    table.forEach((row, rowOffset) =>
      row.forEach((cell, cellOffset) => {
        const from = tableStart + rowOffset + 1 + cellOffset + 1;
        cells.push({ from, to: from + cell.content.size });
      }),
    );
    const current = cells.findIndex((cell) => $from.pos >= cell.from && $from.pos <= cell.to);
    const next = cells[current + direction];
    if (!next) {
      if (direction === 1 && dispatch) {
        const lastRow = table.child(table.childCount - 1);
        const row = N.table_row!.create(null, Array.from({ length: lastRow.childCount }, () => N.table_cell!.create()));
        const insertAt = tableStart + table.content.size;
        const tr = state.tr.insert(insertAt, row);
        dispatch(tr.setSelection(TextSelection.create(tr.doc, insertAt + 2)).scrollIntoView());
      }
      return true;
    }
    dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, next.to)).scrollIntoView());
    return true;
  };

const noBreakHere: Command = (state) => Boolean(inCell(state)) || state.selection.$from.parent.type === N.heading;

const headingToText: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type !== N.heading) return false;
  dispatch?.(state.tr.setBlockType($from.before(), $from.after(), N.paragraph!, { src: $from.parent.attrs.src, uid: $from.parent.attrs.uid }));
  return true;
};

const mergeIntoList: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type !== N.paragraph) return false;
  const depth = $from.depth - 1;
  const index = $from.index(depth);
  if (index === 0) return false;
  const previous = $from.node(depth).child(index - 1);
  if (previous.type !== N.bullet_list && previous.type !== N.ordered_list) return false;
  const previousStart = $from.before() - previous.nodeSize;
  let target = -1;
  previous.descendants((node, pos) => {
    if (node.isTextblock) target = previousStart + 1 + pos + node.nodeSize - 1;
    return true;
  });
  if (target < 0) return false;
  if (dispatch) {
    const tr = state.tr.delete($from.before(), $from.after());
    tr.insert(target, $from.parent.content);
    dispatch(tr.setSelection(TextSelection.create(tr.doc, target)).scrollIntoView());
  }
  return true;
};

const deleteIntoAtom: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size || inCell(state)) return false;
  if ($from.parent.type === N.code_block) return true;
  for (let depth = $from.depth - 1; depth >= 0; depth--) {
    const parent = $from.node(depth);
    const index = $from.index(depth);
    if (index + 1 >= parent.childCount) continue;
    const next = parent.child(index + 1);
    const direct = depth === $from.depth - 1;
    if (direct && next.isTextblock && next.type !== N.code_block) return false;
    if (direct && parent.type === N.list_item && (next.type === N.bullet_list || next.type === N.ordered_list)) {
      if (!next.firstChild?.firstChild?.isTextblock) return true;
      dispatch?.(state.tr.delete($from.pos, $from.after() + 3).scrollIntoView());
      return true;
    }
    if (next.type === N.list_item) {
      if (depth !== $from.depth - 2 || !next.firstChild?.isTextblock) return true;
      dispatch?.(state.tr.delete($from.pos, $from.after(depth + 1) + 2).scrollIntoView());
      return true;
    }
    return true;
  }
  return true;
};

const enterTable =
  (direction: 1 | -1): Command =>
  (state, dispatch, view) => {
    const { $from, empty } = state.selection;
    if (!empty || !view || inCell(state) || !$from.parent.isTextblock) return false;
    if (!view.endOfTextblock(direction === 1 ? "down" : "up")) return false;
    const depth = $from.depth - 1;
    const index = $from.index(depth);
    const parent = $from.node(depth);
    const neighbour = parent.maybeChild(index + direction);
    if (!neighbour || neighbour.type !== N.table) return false;
    const tablePos = direction === 1 ? $from.after() : $from.before() - neighbour.nodeSize;
    const inside = direction === 1 ? tablePos + 3 : tablePos + neighbour.nodeSize - 3;
    const hit = pointInto(view, tablePos, neighbour.nodeSize, direction);
    const selection = hit !== undefined && state.doc.resolve(hit).parent.isTextblock ? TextSelection.create(state.doc, hit) : Selection.near(state.doc.resolve(inside), direction === 1 ? 1 : -1);
    dispatch?.(state.tr.setSelection(selection).scrollIntoView());
    return true;
  };

const tableOf = (doc: PMNode, pos: number) => {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type === N.table) return $pos.before(depth);
  return -1;
};

const selectionGuard = new Plugin({
  filterTransaction(tr) {
    if (!tr.selectionSet || tr.docChanged) return true;
    const { from, to, empty } = tr.selection;
    if (empty || "$anchorCell" in tr.selection) return true;
    return tableOf(tr.doc, from) === tableOf(tr.doc, to);
  },
  appendTransaction(_transactions, _old, state) {
    const { $from, empty } = state.selection;
    if (!empty) return null;
    const before = $from.nodeBefore;
    if (before?.type === N.inline_island && before.attrs.decoration && !$from.nodeAfter) {
      let pos = $from.pos;
      let node = $from.parent.childBefore($from.parentOffset);
      while (node.node?.type === N.inline_island && node.node.attrs.decoration) {
        pos -= node.node.nodeSize;
        node = $from.parent.childBefore(pos - $from.start());
      }
      return state.tr.setSelection(TextSelection.create(state.doc, pos));
    }
    return null;
  },
});

const loose = (marks: readonly PMMark[]) => marks.filter((mark) => mark.type.spec.inclusive === false);

const stickyMarks = new Plugin({
  appendTransaction(transactions, old, state) {
    const typed = transactions.length === 1 ? transactions[0]! : null;
    const { $cursor } = state.selection as TextSelection;
    if (!$cursor || !typed?.docChanged || typed.steps.length !== 1 || typed.getMeta("paste") || typed.getMeta("history$")) return null;
    const ranges: [number, number, number, number][] = [];
    typed.steps[0]!.getMap().forEach((from, to, start, end) => ranges.push([from, to, start, end]));
    if (ranges.length !== 1) return null;
    const [from, to, start, end] = ranges[0]!;
    const $from = old.doc.resolve(from);
    if (!$from.parent.isTextblock || $from.parent.type === N.code_block || to > $from.end() || $cursor.pos !== end) return null;
    const runs: PMMark[][] = [];
    if (to > from)
      old.doc.nodesBetween(from, to, (node) => {
        if (node.isText) runs.push(loose(node.marks));
      });
    let kept = loose(old.storedMarks ?? []);
    for (const mark of runs[0] ?? []) if (runs.every((run) => run.some((other) => other.eq(mark))) && !kept.some((other) => other.type === mark.type)) kept.push(mark);
    let text = true;
    if (end > start)
      state.doc.nodesBetween(start, end, (node) => {
        if (node.isInline && !node.isText) text = false;
        if (node.isText) kept = kept.filter((mark) => !mark.type.isInSet(node.marks) || mark.isInSet(node.marks));
      });
    if (!text || !kept.length) return null;
    const tr = state.tr;
    if (end > start) for (const mark of kept) tr.addMark(start, end, mark);
    for (const mark of kept) tr.addStoredMark(mark);
    return tr;
  },
});

const leaveMark: Command = (state, dispatch) => {
  const { $cursor } = state.selection as TextSelection;
  if (!$cursor || !loose(state.storedMarks ?? []).some((mark) => !mark.isInSet($cursor.marks()))) return false;
  dispatch?.(state.tr.setStoredMarks($cursor.marks()));
  return true;
};

const backspaceIntoAtom: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || !$from.parent.isTextblock || inCell(state)) return false;
  const depth = $from.depth - 1;
  const index = $from.index(depth);
  if (index === 0) return false;
  const previous = $from.node(depth).child(index - 1);
  const previousEnd = $from.before();
  if (previous.type === N.horizontal_rule) {
    if ($from.parent.content.size === 0) return false;
    dispatch?.(state.tr.delete(previousEnd - previous.nodeSize, previousEnd).scrollIntoView());
    return true;
  }
  if (previous.type === N.island) return true;
  if (previous.type === N.code_block || previous.type === N.table || previous.type === N.container || previous.type === N.blockquote) {
    if ($from.parent.content.size || !dispatch) return true;
    const tr = state.tr.delete($from.before(), $from.after());
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(previousEnd - 1), -1)).scrollIntoView());
    return true;
  }
  return false;
};

const placeholderPlugin = new Plugin({
  props: {
    decorations(state) {
      const { $from, empty } = state.selection;
      for (let depth = inCell(state); depth > 0; depth--)
        if ($from.node(depth).type === N.table) return DecorationSet.create(state.doc, [Decoration.node($from.before(depth), $from.after(depth), { "data-nbr-caret": "" })]);
      if (!empty) return null;
      const parent = $from.parent;
      if (!parent.isTextblock || parent.content.size || parent.type === N.code_block) return null;
      const label = parent.type === N.heading ? `Heading ${parent.attrs.level}` : $from.node(-1)?.type === N.list_item ? "List" : "Write, or type / to insert";
      return DecorationSet.create(state.doc, [Decoration.node($from.before(), $from.after(), { "data-nbr-placeholder": label })]);
    },
  },
});

function markRule(pattern: RegExp, type: MarkType) {
  return new InputRule(pattern, (state, match, matchStart, end) => {
    if (M.code!.isInSet(state.doc.resolve(end).marks()) || M.code!.isInSet(state.storedMarks ?? [])) return null;
    const text = match[1]!;
    const start = matchStart + match[0].indexOf(match[0].match(/[*`~]/)![0]);
    const tr = state.tr.insertText(text, start, end);
    tr.addMark(start, start + text.length, type.create());
    tr.removeStoredMark(type);
    return tr;
  });
}

const rules = inputRules({
  rules: [
    wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list!),
    wrappingInputRule(/^(1)[.)]\s$/, N.ordered_list!, (match) => ({ start: Number(match[1]) }), (match, node) => node.childCount + node.attrs.start === Number(match[1])),
    wrappingInputRule(/^\s*>\s$/, N.blockquote!),
    textblockTypeInputRule(/^(#{1,6})\s$/, N.heading!, (match) => ({ level: match[1]!.length })),
    textblockTypeInputRule(/^```([\w+#.-]*)\s$/, N.code_block!, (match) => ({ language: match[1] })),
    new InputRule(/^---$/, (state, _match, start) => {
      const $start = state.doc.resolve(start);
      if ($start.parent.type !== N.paragraph) return null;
      const host = $start.node(-1).type;
      if ($start.parent.textContent.length !== 2 || inCell(state) || (host.name !== "doc" && host !== N.container)) return null;
      const from = $start.before();
      const to = $start.after();
      const tr = state.tr.replaceWith(from, to, [N.horizontal_rule!.create(), N.paragraph!.create()]);
      return tr.setSelection(TextSelection.create(tr.doc, from + 2));
    }),
    markRule(/(?:^|[^\w*])\*\*([^*\s][^*]*)\*\*$/, M.strong!),
    markRule(/(?:^|[^\w*])\*([^*\s][^*]*)\*$/, M.em!),
    markRule(/`([^`]+)`$/, M.code!),
    markRule(/~~([^~]+)~~$/, M.strike!),
  ],
});

const toggleAll =
  (type: MarkType): Command =>
  (state, dispatch) => {
    const { from, to, empty } = state.selection;
    if (empty) return toggleMark(type)(state, dispatch);
    let all = true;
    let any = false;
    state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return true;
      any = true;
      if (!type.isInSet(node.marks)) all = false;
      return true;
    });
    if (!any) return false;
    if (dispatch) {
      const tr = all ? state.tr.removeMark(from, to, type) : state.tr.addMark(from, to, type.create());
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

const selectWithin: Command = (state, dispatch) => {
  const { $from, from, to } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    const scoped = node.type === N.code_block || node.type === N.table_cell || node.type === N.table_header;
    if (scoped || (node.isTextblock && depth === $from.depth)) {
      const start = $from.start(depth);
      const end = $from.end(depth);
      if (!scoped && from === start && to === end) return false;
      dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, start, end)));
      return true;
    }
  }
  return false;
};

const enterInCell: Command = (state, dispatch) => {
  if (!inCell(state)) return false;
  const { $from } = state.selection;
  let depth = $from.depth;
  while (depth > 0 && $from.node(depth).type !== N.table) depth--;
  const tableStart = $from.start(depth);
  const map = TableMap.get($from.node(depth));
  const cell = map.findCell($from.before(depth + 2) - tableStart);
  if (!dispatch) return true;
  let tr = state.tr;
  const lastRow = cell.bottom >= map.height;
  if (lastRow && !addRowAfter(state, (next) => (tr = next))) return true;
  const table = tr.doc.resolve(tableStart).parent;
  const after = TableMap.get(table);
  const target = tableStart + after.map[cell.bottom * after.width + (lastRow ? 0 : cell.left)]!;
  const node = tr.doc.nodeAt(target)!;
  dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(target + node.nodeSize - 1), -1)).scrollIntoView());
  return true;
};

const extendInCell =
  (forward: boolean): Command =>
  (state, dispatch) => {
    if (!inCell(state)) return false;
    const { $head, anchor } = state.selection;
    const edge = forward ? $head.end() : $head.start();
    if ($head.pos === edge) return true;
    dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, anchor, edge)));
    return true;
  };

const leaveCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== N.code_block || $from.parentOffset !== $from.parent.content.size) return false;
  if (!$from.parent.textContent.endsWith("\n\n")) return false;
  if (dispatch) {
    const end = $from.end();
    const tr = state.tr.delete(end - 2, end);
    const after = tr.mapping.map($from.after());
    tr.insert(after, N.paragraph!.create());
    dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  }
  return true;
};

const insertSpaces: Command = (state, dispatch) => {
  const { $from, $to, empty } = state.selection;
  if ($from.parent.type !== N.code_block) return false;
  if (empty || !$from.sameParent($to)) {
    dispatch?.(state.tr.insertText("  "));
    return true;
  }
  if (dispatch) {
    const text = $from.parent.textContent;
    const base = $from.start();
    const tr = state.tr;
    for (let start = lineStart(text, $from.parentOffset); start <= $to.parentOffset; ) {
      if (text[start] !== "\n" && start < text.length) tr.insertText("  ", tr.mapping.map(base + start));
      const next = text.indexOf("\n", start);
      if (next === -1 || next >= $to.parentOffset) break;
      start = next + 1;
    }
    dispatch(tr);
  }
  return true;
};

const lineStart = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;

const indentNewline: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== N.code_block) return false;
  const text = $from.parent.textContent;
  const start = lineStart(text, $from.parentOffset);
  const before = text.slice(start, $from.parentOffset);
  const indent = /^[ \t]*/.exec(before)![0];
  if (dispatch) {
    const base = $from.start();
    if (before && !before.trim()) dispatch(state.tr.insertText("\n", base + start, $from.pos).scrollIntoView());
    else dispatch(state.tr.insertText(`\n${indent}`).scrollIntoView());
  }
  return true;
};

const dedentLine: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if ($from.parent.type !== N.code_block) return false;
  if (!dispatch) return true;
  const text = $from.parent.textContent;
  const base = $from.start();
  const last = $from.sameParent($to) ? $to.parentOffset : $from.parentOffset;
  const tr = state.tr;
  for (let start = lineStart(text, $from.parentOffset); start <= last; ) {
    const remove = /^( {1,2}|\t)/.exec(text.slice(start))?.[0].length ?? 0;
    if (remove) tr.delete(tr.mapping.map(base + start), tr.mapping.map(base + start + remove));
    const next = text.indexOf("\n", start);
    if (next === -1 || next >= last) break;
    start = next + 1;
  }
  if (tr.docChanged) dispatch(tr);
  return true;
};

const liftAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.node(-1)?.type !== N.list_item) return false;
  return liftListItem(N.list_item!)(state, dispatch);
};

const codeFenceOnEnter: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type !== N.paragraph) return false;
  const match = /^```([\w+#.-]*)$/.exec($from.parent.textContent);
  if (!match) return false;
  if (dispatch) {
    const from = $from.before();
    const tr = state.tr.replaceWith(from, $from.after(), N.code_block!.create({ language: match[1] }));
    dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 1)));
  }
  return true;
};

function pointInto(view: EditorView, nodePos: number, nodeSize: number, direction: 1 | -1): number | undefined {
  const dom = view.nodeDOM(nodePos) as HTMLElement | null;
  if (!dom?.getBoundingClientRect) return undefined;
  const rect = dom.getBoundingClientRect();
  const caret = view.coordsAtPos(view.state.selection.head);
  const left = Math.min(Math.max(caret.left, rect.left + 2), rect.right - 2);
  const top = direction === 1 ? rect.top + 6 : rect.bottom - 6;
  const hit = view.posAtCoords({ left, top });
  if (!hit || hit.pos <= nodePos || hit.pos >= nodePos + nodeSize) return undefined;
  return hit.pos;
}

const tableVertical =
  (direction: 1 | -1): Command =>
  (state, dispatch, view) => {
    const { $from, empty } = state.selection;
    if (!empty || !view) return false;
    let depth = $from.depth;
    while (depth > 0 && $from.node(depth).type !== N.table_cell && $from.node(depth).type !== N.table_header) depth--;
    if (depth < 3 || !view.endOfTextblock(direction === 1 ? "down" : "up")) return false;
    const tableDepth = depth - 2;
    const table = $from.node(tableDepth);
    const targetRow = $from.index(tableDepth) + direction;
    const column = $from.index(depth - 1);
    let target: Selection;
    if (targetRow < 0 || targetRow >= table.childCount) {
      const pos = direction === 1 ? $from.after(tableDepth) : $from.before(tableDepth);
      target = Selection.near(state.doc.resolve(pos), direction);
    } else {
      let pos = $from.start(tableDepth);
      for (let row = 0; row < targetRow; row++) pos += table.child(row).nodeSize;
      const row = table.child(targetRow);
      pos += 1;
      const index = Math.min(column, row.childCount - 1);
      for (let cell = 0; cell < index; cell++) pos += row.child(cell).nodeSize;
      const cell = row.child(index);
      target = TextSelection.create(state.doc, direction === 1 ? pos + 1 : pos + cell.nodeSize - 1);
      const hit = pointInto(view, pos, cell.nodeSize, direction);
      if (hit !== undefined) target = TextSelection.create(state.doc, hit);
    }
    dispatch?.(state.tr.setSelection(target).scrollIntoView());
    return true;
  };

const exitEmptyItem: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.content.size || $from.node(-1)?.type !== N.list_item) return false;
  return liftListItem(N.list_item!)(state, dispatch);
};

interface BusMember {
  shift(file: number, results: SaveResult[]): void;
  relocate(file: number, to: (offset: number) => number): void;
  repeats(file: number): boolean;
  hold(moving: boolean): void;
  flush(): Promise<void>;
  busy(): boolean;
  view(): EditorView;
  undo(): boolean;
  redo(): boolean;
  ready(): Promise<void>;
  inside(): Inside | null;
}

type Inside = { file: number; at: number; up: number };
type Mark = { index: number; at: number };

export interface Bus {
  members: Set<BusMember>;
  reloadAll: () => Promise<void>;
  inserts: string[];
  redos: string[];
  texts: Map<string, EditorView>;
  record: (result: Record<string, unknown>, owner?: EditorView, redone?: boolean) => void;
  edits: number;
  available: Map<number, Promise<Record<string, unknown>>>;
  saving: Promise<void> | null;
  last?: EditorView;
  step?: (from: Element, down: boolean, pick?: boolean) => boolean;
  moveFrom?: (title: HTMLElement, direction: 1 | -1) => boolean;
  titleOf?: (body: Element) => HTMLElement | null;
  mark?: (from: Element) => Mark | null;
  focusAt?: (mark: Mark) => boolean;
  undoFrom?: (title: Element) => boolean;
  itemElement?: (from: Element) => HTMLElement | null;
  preview?: (from: Element, title: string, text: string) => HTMLElement | null;
}

let remountTimer: ReturnType<typeof setTimeout> | undefined;
const scheduleRemount = () => {
  clearTimeout(remountTimer);
  remountTimer = setTimeout(() => document.dispatchEvent(new Event("nimbus:remount")), 50);
};

function guardChrome(root: HTMLElement, editable: (target: Element) => boolean) {
  root.addEventListener("mousedown", (event) => {
    const target = event.target as Element;
    if (!editable(target) && !target.closest("a, button, summary, input, textarea, select, [role='tab'], [data-nbr-prop]")) event.preventDefault();
  });
}

function nodeViews(loaded: Loaded, spawn: (holder: HTMLElement) => Promise<ReviewEditor>) {
  const live = new Map<string, { editors: Promise<ReviewEditor>[]; uses: number }>();
  const framed = (node: PMNode): NodeView => {
    if (!node.attrs.shell) return null as unknown as NodeView;
    const { dom, contentDOM } = DOMSerializer.renderSpec(document, node.type.spec.toDOM!(node));
    return {
      dom: dom as HTMLElement,
      contentDOM: contentDOM as HTMLElement | undefined,
      update: (next) => next.sameMarkup(node),
      ignoreMutation: (mutation) => mutation.type !== "selection" && (mutation.type === "attributes" || !contentDOM?.contains(mutation.target)),
    };
  };
  return {
    paragraph: framed,
    heading: framed,
    blockquote: framed,
    bullet_list: framed,
    ordered_list: framed,
    horizontal_rule: framed,
    table: (node: PMNode): NodeView => {
      const shell = shellFrame(node.attrs.shell as string | null);
      const table = document.createElement("table");
      const contentDOM = table.appendChild(document.createElement("tbody"));
      let dom: HTMLElement;
      if (shell) {
        dom = shell.dom;
        shell.slot.replaceWith(table);
      } else {
        dom = document.createElement("div");
        dom.className = "nb-table-scroll";
        dom.append(table);
      }
      table.parentElement!.setAttribute("data-nbr-table", "");
      return {
        dom,
        contentDOM,
        update: (next) => next.type === node.type && next.attrs.shell === node.attrs.shell,
        ignoreMutation: (mutation) => mutation.type !== "selection" && (mutation.type === "attributes" || !contentDOM.contains(mutation.target)),
      };
    },
    island: (node: PMNode): NodeView => {
      const key = node.attrs.html as string;
      const dom = (loaded.islands.get(key) as HTMLElement | undefined) ?? document.createElement("div");
      dom.setAttribute("contenteditable", "false");
      dom.setAttribute("data-nbr-island", "");
      dom.toggleAttribute("data-nbr-inert", loaded.inert.has(key));
      dom.removeAttribute("data-nbr-lifted");
      const kept = live.get(key);
      const entry = kept ?? { editors: (loaded.regions.get(key) ?? []).map((holder) => spawn(holder as HTMLElement)), uses: 0 };
      entry.uses++;
      live.set(key, entry);
      if (!kept || !loaded.islands.has(key)) guardChrome(dom, (target) => Boolean(target.closest(".nbr-pm") && target.closest(".nbr-pm") !== dom.closest(".nbr-pm")));
      return {
        dom,
        update: (next) => next.type === N.island && next.attrs.html === node.attrs.html,
        ignoreMutation: () => true,
        stopEvent: () => true,
        destroy: () => {
          entry.uses--;
          queueMicrotask(() => {
            if (entry.uses > 0 || live.get(key) !== entry) return;
            live.delete(key);
            entry.editors.forEach((editor) => void editor.then((instance) => instance.destroy()));
          });
        },
      };
    },
    container: (node: PMNode): NodeView => {
      const entry = loaded.containers.get(node.attrs.html);
      if (!entry) {
        const dom = document.createElement("div");
        return { dom, contentDOM: dom };
      }
      const shell = entry.shell as HTMLElement;
      const content = entry.content as HTMLElement;
      shell.setAttribute("data-nbr-shell", "");
      shell.removeAttribute("data-nbr-lifted");
      content.setAttribute("data-nbr-content", "");
      content.replaceChildren();
      for (const element of shell.querySelectorAll("*")) if (!content.contains(element) && !element.contains(content)) element.setAttribute("contenteditable", "false");
      guardChrome(shell, (target) => content.contains(target));
      return {
        dom: shell,
        contentDOM: content,
        stopEvent: (event) => Boolean((event.target as Element | null)?.closest?.("[data-nbr-prop]")),
        update: (next) => next.type === N.container && next.attrs.html === node.attrs.html,
        ignoreMutation: (mutation) => mutation.type === "attributes" || (mutation.type !== "selection" && !content.contains(mutation.target)),
      };
    },
    inline_island: (node: PMNode): NodeView => {
      const dom = document.createElement("span");
      dom.setAttribute("data-nbr-inline-island", "");
      dom.style.display = "contents";
      dom.innerHTML = node.attrs.html;
      dom.setAttribute("contenteditable", "false");
      return { dom, update: (next) => next.type === N.inline_island && next.attrs.html === node.attrs.html, ignoreMutation: () => true, stopEvent: (event) => event.type !== "mousedown" };
    },
    code_block: (node: PMNode): NodeView => {
      const holder = document.createElement("div");
      holder.innerHTML = node.attrs.html ?? "";
      const figure = (holder.querySelector("figure") as HTMLElement | null) ?? document.createElement("figure");
      if (!figure.classList.contains("nb-code-figure")) figure.className = "nb-code-figure";
      figure.setAttribute("data-nb-lang", node.attrs.language || "text");
      let pre = figure.querySelector("pre");
      if (!pre) {
        pre = document.createElement("pre");
        pre.className = "astro-code";
        figure.append(pre);
      }
      for (const stale of figure.querySelectorAll(".nb-code-copy")) stale.remove();
      const rendered = pre.querySelector("code");
      const code = document.createElement("code");
      const layer = rendered && rendered.textContent?.replace(/\n$/, "") === node.textContent ? rendered : null;
      pre.replaceChildren(code);
      if (layer) {
        layer.setAttribute("data-nbr-code-layer", "");
        layer.setAttribute("aria-hidden", "true");
        layer.setAttribute("contenteditable", "false");
        pre.setAttribute("data-nbr-layered", "");
        pre.append(layer);
      }
      for (const element of figure.querySelectorAll("*")) if (element !== pre && element !== code && !element.contains(pre)) element.setAttribute("contenteditable", "false");
      figure.addEventListener("mousedown", (event) => {
        if (!pre.contains(event.target as Node)) event.preventDefault();
      });
      const chrome = new MutationObserver(() => {
        for (const child of figure.children) if (child !== pre && !child.contains(pre)) child.setAttribute("contenteditable", "false");
      });
      chrome.observe(figure, { childList: true });
      const original = node.textContent;
      const sync = (current: PMNode) => {
        if (layer) pre.toggleAttribute("data-nbr-layered", current.textContent === original);
      };
      if (!rendered) scheduleRemount();
      return {
        dom: figure,
        contentDOM: code,
        stopEvent: (event) => !pre.contains(event.target as Node),
        update: (next) => {
          if (next.type !== N.code_block || ["language", "meta", "html", "uid"].some((name) => next.attrs[name] !== node.attrs[name])) return false;
          sync(next);
          return true;
        },
        ignoreMutation: (mutation) => mutation.type === "attributes" || (mutation.type !== "selection" && !code.contains(mutation.target)),
        destroy: () => chrome.disconnect(),
      };
    },
  };
}

interface Baseline {
  uids: string[];
  nodes: Map<string, PMNode>;
}

const parseSrc = (src: string | null) => {
  const match = src ? /^(\d+):(\d+)-(\d+)$/.exec(src) : null;
  return match ? { file: Number(match[1]), start: Number(match[2]), end: Number(match[3]) } : null;
};

type Relocation = [start: number, end: number, to: number][];

const HEADINGS = "h1, h2, h3, h4, h5, h6";
const slugText = (heading: Element) => (heading.textContent ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const relocator = (map: Relocation) => (offset: number) => {
  let before: Relocation[number] | undefined;
  for (const segment of map) {
    const [start, end, to] = segment;
    if (offset >= start && offset <= end) return offset - start + to;
    if (end < offset && (!before || end > before[1])) before = segment;
  }
  return before ? offset - before[1] + before[2] + before[1] - before[0] : offset;
};

const sameUnit = (a: PMNode, b: PMNode) => {
  if (a.type !== b.type) return false;
  if (a.type === N.container || a.type === N.island) return a.attrs.html === b.attrs.html;
  const ignored = new Set(["src", "uid", "id", "shell"]);
  for (const key of Object.keys(a.attrs)) if (!ignored.has(key) && a.attrs[key] !== b.attrs[key]) return false;
  const shared = { src: a.attrs.src, uid: a.attrs.uid, ...("shell" in a.attrs ? { shell: a.attrs.shell } : {}), ...("id" in a.attrs ? { id: a.attrs.id } : {}) };
  return a.content.eq(b.content) && a.sameMarkup(a.type.create({ ...b.attrs, ...shared }, null, b.marks));
};

function lcs(base: string[], current: (string | null)[]): [number, number][] {
  const n = base.length;
  const m = current.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) table[i]![j] = base[i] === current[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (base[i] === current[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

interface Op {
  file: number;
  replace: [number, number][];
  anchor?: { start: number; end: number; side: "after" | "before"; node: Md; skip?: number };
  before: Md[];
  after: Md[];
  sent: PMNode[];
  anchorUid?: string;
  key?: string;
}

const bases = new Map<number, string>();
let undoing: Promise<unknown> = Promise.resolve();
let activity = 0;
let working = 0;
let dragging = false;
let moving = 0;
const parked: Held[] = [];

const stampsOf = (root: ParentNode) =>
  [...root.querySelectorAll("[data-nbr], [data-nbr-code]")].map((element) => (element.getAttribute("data-nbr") ?? element.getAttribute("data-nbr-code")!).split("."));

const stampFiles = (root: ParentNode) => [...new Set(stampsOf(root).map(([file]) => Number(file)))];

const repeatedFiles = (root: ParentNode) => {
  const first = new Map<string, Element>();
  const files = new Set<number>();
  for (const element of root.querySelectorAll("[data-nbr], [data-nbr-code]")) {
    const [file, , range] = (element.getAttribute("data-nbr") ?? element.getAttribute("data-nbr-code")!).split(".");
    const key = `${file}.${range}`;
    const seen = first.get(key);
    if (!seen) first.set(key, element);
    else if (!seen.contains(element) && !element.contains(seen)) files.add(Number(file));
  }
  return files;
};

const doubted = new Set<number>();

const noteBases = (root: ParentNode) => {
  for (const [file, rev] of stampsOf(root))
    if (rev) {
      bases.set(Number(file), rev);
      doubted.delete(Number(file));
    }
};

export async function startEditor(options: EditorOptions): Promise<ReviewEditor> {
  const { root, post, toast } = options;
  installHold();
  noteBases(root);
  if (!document.getElementById("nbr-pm-style")) {
    const style = document.createElement("style");
    style.id = "nbr-pm-style";
    style.textContent = STYLE;
    document.head.append(style);
  }

  const files = stampFiles(root);
  let codeUnits = options.units ?? (((await post("units", { files })).code as CodeUnit[] | undefined) ?? []);
  let repeated = repeatedFiles(root);
  let loaded = loadDocument(root, codeUnits);
  const islandText = () => new Map([...loaded.islands].map(([key, element]) => [key, element.textContent?.replace(/\s+/g, " ") ?? ""]));
  let plain = islandText();
  root.replaceChildren();
  const bus: Bus = options.bus ?? {
    members: new Set(),
    reloadAll: async () => {},
    inserts: [],
    redos: [],
    texts: new Map(),
    edits: 0,
    available: new Map(),
    saving: null,
    record: (result, owner, redone) => {
      for (const id of (result.dropped as string[] | undefined) ?? []) {
        const at = bus.inserts.indexOf(id);
        if (at !== -1) bus.inserts.splice(at, 1);
        bus.texts.delete(id);
      }
      if (typeof result.redo === "string") bus.redos.push(result.redo);
      if (typeof result.undo !== "string") return;
      if (!redone) bus.redos.length = 0;
      bus.inserts.push(result.undo);
      if (owner) bus.texts.set(result.undo, owner);
    },
  };
  const spawn = (holder: HTMLElement) => startEditor({ root: holder, post, toast, onSaved: options.onSaved, onMerged: options.onMerged, units: codeUnits, bus, region: true });

  const baselines = new Map<string, Baseline>();
  const captureBaseline = (doc: PMNode) => {
    baselines.clear();
    const visit = (parent: PMNode, key: string) => {
      const entry: Baseline = { uids: [], nodes: new Map() };
      parent.forEach((child) => {
        if (!child.attrs.src && !MAPPED_TYPES.has(child.type.name)) return;
        entry.uids.push(child.attrs.uid);
        entry.nodes.set(child.attrs.uid, child);
        if (child.type === N.container) visit(child, child.attrs.html);
      });
      baselines.set(key, entry);
    };
    visit(doc, "doc");
  };

  const withUids = (doc: PMNode) => {
    const tr = EditorState.create({ doc }).tr;
    const visit = (parent: PMNode, offset: number) =>
      parent.forEach((child, childOffset) => {
        const pos = offset + childOffset;
        if (child.type.spec.attrs?.uid) tr.setNodeMarkup(pos, null, { ...child.attrs, uid: freshUid() });
        if (child.type === N.container) visit(child, pos + 1);
      });
    visit(doc, 0);
    return tr.doc;
  };

  let saving: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const undoCarets = new Map<number, Caret>();
  const redoCarets = new Map<number, Caret>();
  let rewind: string | true | null = null;
  let redoing = false;
  let lastFailure = "";

  const toolbar = createToolbar();
  let tableBar: ReturnType<typeof createTableAdders> | null = null;
  let grip: ReturnType<typeof createGrip> | null = null;
  const menu = createMenu((message) => toast(message));

  async function pasteMarkdown(target: EditorView, text: string) {
    const { from, to } = target.state.selection;
    activity++;
    working++;
    const result = await post("markdown", { text }).finally(() => working--);
    const holder = document.createElement("div");
    holder.innerHTML = typeof result.html === "string" ? result.html : "";
    if (result.status !== "ok" || !holder.childNodes.length) {
      target.dispatch(target.state.tr.insertText(text, from, to).scrollIntoView());
      return;
    }
    const parsed = clipboardParser.parseSlice(holder);
    const slice = new Slice(trimCode(withoutShells(parsed.content, OPAQUE)), parsed.openStart, parsed.openEnd);
    const lead = /^[ \t]*/.exec(text)![0];
    const trail = /[ \t]*$/.exec(text)![0];
    const tr = target.state.tr.replaceRange(from, to, slice);
    if (slice.openStart > 0) {
      if (trail) tr.insertText(trail, tr.mapping.map(to));
      if (lead) tr.insertText(lead, from);
    }
    target.dispatch(tr.scrollIntoView());
  }

  const refocus = async (mark: Mark | null | undefined) => {
    if (!mark) return false;
    for (let attempt = 0; attempt < 20; attempt++) {
      if (bus.focusAt?.(mark)) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
  };

  const release = () => {
    const items = held!;
    if (!items.length && !pressed) return setHeld(null);
    const finish = (waited: number) => {
      if (pressed && waited < 80) return void setTimeout(() => finish(waited + 1), 25);
      setHeld(null);
      replay(items);
    };
    setTimeout(() => finish(0), 30);
  };
  const surface = (target: EditorView) => {
    const panel = target.dom.closest<HTMLElement>("[role='tabpanel']");
    if (!panel?.hidden) return false;
    let group = panel.parentElement;
    while (group && !group.querySelector("[role='tablist']")) group = group.parentElement;
    const panels = [...panel.parentElement!.children].filter((child) => child.getAttribute("role") === "tabpanel");
    const tab = group?.querySelector("[role='tablist']")?.querySelectorAll<HTMLElement>("[role='tab']")[panels.indexOf(panel)];
    if (!tab) return false;
    tab.focus = () => {};
    tab.click();
    delete (tab as { focus?: unknown }).focus;
    target.focus();
    return true;
  };
  const plainText = (node: PMNode) => node.textBetween(0, node.content.size, undefined, "￼");
  const textsBySource = () => {
    const texts = new Map<string, string>();
    for (const other of bus.members)
      other.view().state.doc.descendants((node) => {
        const source = node.isTextblock ? parseSrc(node.attrs.src ?? null) : null;
        if (source) texts.set(`${source.file}:${source.start}`, plainText(node));
      });
    return texts;
  };
  const claim = () => {
    if (held !== null) return () => {};
    setHeld([]);
    return release;
  };
  const showChange = (file: unknown, at: unknown, texts: Map<string, string>) => {
    if (typeof file !== "number" || typeof at !== "number") return false;
    let found: { view: EditorView; pos: number; node: PMNode; start: number; size: number } | null = null;
    for (const other of bus.members) {
      const inner = other.view();
      inner.state.doc.descendants((node, pos) => {
        const source = parseSrc(node.attrs.src ?? null);
        if (!source || source.file !== file || source.start > at || at > source.end || (found && found.size <= source.end - source.start)) return;
        found = { view: inner, pos, node, start: source.start, size: source.end - source.start };
      });
    }
    const change = found as { view: EditorView; pos: number; node: PMNode; start: number } | null;
    if (!change || !surface(change.view)) return false;
    const old = change.node.isTextblock ? texts.get(`${file}:${change.start}`) : undefined;
    const now = plainText(change.node);
    let tail = 0;
    if (old !== undefined) while (tail < old.length && tail < now.length && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
    const { doc } = change.view.state;
    const caret = old === undefined ? change.pos + change.node.nodeSize : change.pos + 1 + now.length - tail;
    change.view.dispatch(change.view.state.tr.setSelection(Selection.near(doc.resolve(Math.min(caret, doc.content.size)), -1)));
    return true;
  };

  const undoInsert: Command = (_state, dispatch) => {
    if (!bus.inserts.length) return false;
    if (dispatch) {
      const mark = document.activeElement ? bus.mark?.(document.activeElement) : null;
      const done = claim();
      activity++;
      working++;
      undoing = undoing
        .catch(() => {})
        .then(async () => {
          await Promise.all([...bus.members].map((member) => member.flush()));
          const id = bus.inserts.pop();
          if (!id) return;
          bus.texts.delete(id);
          const texts = textsBySource();
          const result = await post("revert", { undo: id });
          if (result.status !== "saved") {
            toast("That change can't be undone: the file changed since.");
            return;
          }
          if (typeof result.redo === "string") bus.redos.push(result.redo);
          await bus.reloadAll();
          if (!showChange(result.file, result.at, texts)) await refocus(mark);
        })
        .finally(() => {
          working--;
          done();
        });
    }
    return true;
  };

  const redoInsert: Command = (_state, dispatch) => {
    if (!bus.redos.length) return false;
    if (dispatch) {
      const mark = document.activeElement ? bus.mark?.(document.activeElement) : null;
      const done = claim();
      activity++;
      working++;
      undoing = undoing
        .catch(() => {})
        .then(async () => {
          await Promise.all([...bus.members].map((member) => member.flush()));
          const id = bus.redos.pop();
          if (!id) return;
          const texts = textsBySource();
          const result = await post("redo", { redo: id });
          if (result.status !== "saved") {
            bus.redos.length = 0;
            return;
          }
          bus.record(result, undefined, true);
          await bus.reloadAll();
          if (!showChange(result.file, result.at, texts)) await refocus(mark);
        })
        .finally(() => {
          working--;
          done();
        });
    }
    return true;
  };

  const redoAny: Command = (state, dispatch) => {
    if (!redoDepth(state)) return redoInsert(state, dispatch);
    if (dispatch) surface(view);
    return redo(state, dispatch);
  };

  const undoAny: Command = (state, dispatch) => {
    const top = bus.inserts.at(-1);
    const unsaved = pendingTimer() || Boolean(saving);
    const mine = top !== undefined && bus.texts.get(top) === view;
    const tucked = mine || unsaved || top === undefined ? undefined : [...bus.members].find((other) => other.view() === bus.texts.get(top));
    if (tucked?.view().dom.closest<HTMLElement>("[role='tabpanel']")?.hidden && undoDepth(tucked.view().state)) return dispatch ? tucked.undo() : true;
    if (!undoDepth(state) || !(unsaved || mine || top === undefined)) return undoInsert(state, dispatch);
    if (dispatch && !unsaved && mine) rewind = top;
    if (dispatch) surface(view);
    return undo(state, dispatch);
  };

  const leaveTopLevel = (index: number) => {
    const { doc } = view.state;
    let pos = 0;
    for (let child = 0; child <= index; child++) pos += doc.child(child).nodeSize;
    const next = doc.maybeChild(index + 1);
    const tr = view.state.tr;
    if (!next?.isTextblock) tr.insert(pos, N.paragraph!.create());
    view.focus();
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
    return true;
  };

  const shown = (element: Element) => element.getClientRects().length > 0;

  const stopsIn = (host: Element): Element[] =>
    [...host.querySelectorAll(".nbr-pm, [data-nbr-prop], [data-nbr-content]")].filter(
      (element) => shown(element) && element.parentElement?.closest(".nbr-pm") === view.dom && !element.parentElement?.closest("[data-nbr-prop]") && !element.closest("[data-nbr-preview]"),
    );

  const pickStarter = (target: EditorView) => {
    const { $from } = target.state.selection;
    if (!$from.parent.isTextblock || !PLACEHOLDERS.has($from.parent.textContent)) return;
    target.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, $from.start(), $from.end())));
  };

  const focusStop = (stop: Element, down: boolean, pick = false): boolean => {
    if (stop.hasAttribute("data-nbr-prop")) {
      const field = stop as HTMLElement;
      field.focus();
      const range = document.createRange();
      range.selectNodeContents(field);
      range.collapse(down);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      return true;
    }
    if (stop.hasAttribute("data-nbr-content")) {
      const $pos = view.state.doc.resolve(view.posAtDOM(stop, 0));
      let depth = $pos.depth;
      while (depth > 0 && $pos.node(depth).type !== N.container) depth--;
      if (!depth) return false;
      const { doc } = view.state;
      const target = down ? Selection.findFrom(doc.resolve($pos.start(depth)), 1, true) : Selection.findFrom(doc.resolve($pos.end(depth)), -1, true);
      if (!target || target instanceof NodeSelection) return false;
      view.focus();
      view.dispatch(view.state.tr.setSelection(target).scrollIntoView());
      if (pick) pickStarter(view);
      return true;
    }
    const member = [...bus.members].find((other) => other.view().dom === stop);
    if (!member) return false;
    const inner = member.view();
    inner.focus();
    const { doc } = inner.state;
    const target = down ? Selection.findFrom(doc.resolve(0), 1, true) : Selection.findFrom(doc.resolve(doc.content.size), -1, true);
    inner.dispatch(inner.state.tr.setSelection(target ?? (down ? Selection.atStart(doc) : Selection.atEnd(doc))).scrollIntoView());
    if (pick) pickStarter(inner);
    return true;
  };

  const walkFrom = (index: number, down: boolean): boolean => {
    const { doc } = view.state;
    const offsets: number[] = [];
    doc.forEach((_child, offset) => offsets.push(offset));
    for (let at = index; at >= 0 && at < doc.childCount; at += down ? 1 : -1) {
      const child = doc.child(at);
      const pos = offsets[at]!;
      if (child.type === N.island || child.type === N.container) {
        const host = view.nodeDOM(pos) as Element | null;
        const stops = host ? stopsIn(host) : [];
        const stop = down ? stops[0] : stops.at(-1);
        if (stop && focusStop(stop, down)) return true;
        continue;
      }
      const target = down ? Selection.findFrom(doc.resolve(pos + 1), 1, true) : Selection.findFrom(doc.resolve(pos + child.nodeSize - 1), -1, true);
      if (target && !(target instanceof NodeSelection)) {
        view.focus();
        view.dispatch(view.state.tr.setSelection(target).scrollIntoView());
        return true;
      }
    }
    return down ? leaveTopLevel(doc.childCount - 1) : false;
  };

  if (!options.region) {
    const hostOf = (from: Element) => {
      let found: { index: number; host: Element } | null = null;
      view.state.doc.forEach((_child, offset, index) => {
        const host = view.nodeDOM(offset) as Element | null;
        if (!found && host?.contains(from)) found = { index, host };
      });
      return found as { index: number; host: Element } | null;
    };
    bus.step = (from, down, pick) => {
      const found = hostOf(from);
      if (!found) return false;
      const stops = stopsIn(found.host);
      const at = stops.findIndex((stop) => stop === from || stop.contains(from));
      const next = at === -1 ? undefined : stops[at + (down ? 1 : -1)];
      if (next && focusStop(next, down, pick)) return true;
      return walkFrom(found.index + (down ? 1 : -1), down);
    };
    bus.mark = (from) => {
      const found = hostOf(from);
      if (!found) return null;
      let index = 0;
      for (let child = 0; child < found.index; child++) if (rendered(view.state.doc.child(child))) index++;
      return { index, at: stopsIn(found.host).findIndex((stop) => stop === from || stop.contains(from)) };
    };
    bus.focusAt = (mark) => {
      const { doc } = view.state;
      let index = doc.childCount - 1;
      for (let child = 0, seen = 0; child < doc.childCount; child++) {
        if (!rendered(doc.child(child))) continue;
        index = child;
        if (seen++ === mark.index) break;
      }
      let pos = 0;
      for (let child = 0; child < index; child++) pos += doc.child(child).nodeSize;
      const node = doc.child(index);
      if (node.type !== N.island && node.type !== N.container) {
        const selection = Selection.findFrom(doc.resolve(pos + node.nodeSize), -1, true);
        if (!selection) return false;
        view.focus();
        view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
        return true;
      }
      const host = view.nodeDOM(pos);
      const stops = host instanceof Element ? stopsIn(host) : [];
      const stop = stops[Math.min(Math.max(mark.at, 0), stops.length - 1)];
      return stop ? focusStop(stop, false) : false;
    };
    bus.moveFrom = (title, direction) => {
      const found = hostOf(title);
      if (!found || view.state.doc.child(found.index).type !== N.container) return false;
      const at = stopsIn(found.host).findIndex((stop) => stop === title || stop.contains(title));
      const chosen = window.getSelection();
      const offsetOf = (node: Node | null | undefined, inner: number) => {
        if (!node || !title.contains(node)) return -1;
        const range = document.createRange();
        range.selectNodeContents(title);
        range.setEnd(node, inner);
        return range.toString().length;
      };
      const ends = [offsetOf(chosen?.anchorNode, chosen?.anchorOffset ?? 0), offsetOf(chosen?.focusNode, chosen?.focusOffset ?? 0)];
      const back = async (index: number) => {
        for (let attempt = 0; attempt < 20; attempt++) {
          const host = view.nodeDOM(topPos(view.state.doc, index));
          const stop = host instanceof Element ? stopsIn(host)[at] : undefined;
          if (stop instanceof HTMLElement && stop.hasAttribute("data-nbr-prop") && focusStop(stop, false)) {
            const points = ends.map((offset) => {
              const walker = document.createTreeWalker(stop, NodeFilter.SHOW_TEXT);
              let left = offset;
              for (let node = walker.nextNode() as Text | null; node && left >= 0; node = walker.nextNode() as Text | null) {
                if (left <= node.data.length) return [node, left] as const;
                left -= node.data.length;
              }
              return null;
            });
            if (points[0] && points[1]) window.getSelection()?.setBaseAndExtent(points[0][0], points[0][1], points[1][0], points[1][1]);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      };
      void moveStructure(
        () => {
          const from = hostOf(title)?.index ?? -1;
          const beside = from < 0 ? -1 : neighbour(view.state, from, direction);
          return beside < 0 ? null : { from, beside, side: direction < 0 ? "before" : "after", back };
        },
        () => {},
        true,
      );
      return true;
    };
    bus.undoFrom = (title) => {
      const found = hostOf(title);
      const stops = found ? stopsIn(found.host) : [];
      const body = stops[stops.indexOf(title) + 1];
      const target = (body && [...bus.members].map((member) => member.view()).find((other) => other.dom === body)) ?? view;
      const member = [...bus.members].find((other) => other.view() === target);
      return member ? member.undo() : undoAny(view.state, view.dispatch);
    };
    bus.titleOf = (body) => {
      const found = hostOf(body);
      const stops = found ? stopsIn(found.host) : [];
      const before = stops[stops.indexOf(body) - 1] as HTMLElement | undefined;
      return before?.hasAttribute("data-nbr-prop") && before.isContentEditable ? before : null;
    };
    const itemAt = (from: Element) => {
      const found = hostOf(from);
      if (!found) return null;
      const host = found.host as HTMLElement;
      const stops = stopsIn(host);
      const at = stops.findIndex((stop) => stop === from || stop.contains(from));
      if (at === -1) return null;
      const titled = (stop?: Element) => Boolean(stop?.hasAttribute("data-nbr-prop"));
      const title = titled(stops[at]) ? stops[at]! : titled(stops[at - 1]) ? stops[at - 1]! : null;
      const body = !titled(stops[at]) ? stops[at]! : stops[at + 1] && !titled(stops[at + 1]) ? stops[at + 1]! : null;
      const mine = [title, body].filter((stop): stop is Element => Boolean(stop));
      const alone = stops.length === mine.length;
      let root = mine[0] as HTMLElement;
      while (root !== host && !mine.every((stop) => root.contains(stop))) root = root.parentElement!;
      while (!alone && root !== host && root.parentElement !== host && stopsIn(root.parentElement!).every((stop) => mine.includes(stop))) root = root.parentElement!;
      return root === host && !alone ? null : { root, host, title, body, alone };
    };
    bus.itemElement = (from) => {
      const item = itemAt(from);
      return item ? (item.alone ? item.host : item.root) : null;
    };
    bus.preview = (from, title, text) => {
      const item = itemAt(from);
      if (!item?.title || !item.body || item.root === item.host) return null;
      item.title.setAttribute("data-nbr-preview", "title");
      item.body.setAttribute("data-nbr-preview", "text");
      const preview = item.root.cloneNode(true) as HTMLElement;
      item.title.removeAttribute("data-nbr-preview");
      item.body.removeAttribute("data-nbr-preview");
      const heading = document.createElement("span");
      heading.textContent = title;
      preview.querySelector("[data-nbr-preview='title']")?.replaceChildren(heading);
      const line = document.createElement("p");
      line.textContent = text;
      preview.querySelector("[data-nbr-preview='text']")?.replaceChildren(line);
      for (const element of preview.querySelectorAll("[id]")) element.removeAttribute("id");
      preview.setAttribute("data-nbr-preview", "");
      preview.setAttribute("aria-hidden", "true");
      item.root.after(preview);
      window.getSelection()?.selectAllChildren(heading);
      preview.scrollIntoView({ block: "nearest" });
      return preview;
    };
  }

  const vertical =
    (down: boolean): Command =>
    (state, dispatch, current) => {
      if (!current || !state.selection.empty) return false;
      const { $head } = state.selection;
      const code = $head.parent.type === N.code_block;
      const text = $head.parent.textContent;
      const atEdge = code ? !(down ? text.slice($head.parentOffset) : text.slice(0, $head.parentOffset)).includes("\n") : current.endOfTextblock(down ? "down" : "up");
      if (!atEdge && code) {
        const offset = $head.parentOffset;
        const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
        const column = offset - lineStart;
        let target: number;
        if (down) {
          const nextStart = text.indexOf("\n", offset) + 1;
          const nextEnd = text.indexOf("\n", nextStart);
          target = Math.min(nextStart + column, nextEnd === -1 ? text.length : nextEnd);
        } else {
          const previousStart = text.lastIndexOf("\n", lineStart - 2) + 1;
          target = Math.min(previousStart + column, lineStart - 1);
        }
        dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, $head.start() + target)).scrollIntoView());
        return true;
      }
      if (!atEdge) return false;
      const beyond = down ? Selection.findFrom(state.doc.resolve($head.after()), 1, true) : Selection.findFrom(state.doc.resolve($head.before()), -1, true);
      const inside = beyond && !(beyond instanceof NodeSelection);
      const $edge = state.doc.resolve(down ? $head.after() : $head.before());
      const adjacent = down ? $edge.nodeAfter : $edge.nodeBefore;
      const overComponent = Boolean(adjacent && (adjacent.type === N.island || adjacent.type === N.container));
      const jump = () => {
        dispatch?.(state.tr.setSelection(beyond!).scrollIntoView());
        return true;
      };
      if (options.region) {
        if (!inside) return bus.step?.(current.dom, down) ?? false;
        return overComponent || code ? jump() : false;
      }
      const top = $head.index(0);
      if (inside && beyond.$head.index(0) === top) return overComponent || code ? jump() : false;
      if ($head.depth >= 2 && $head.node(1).type === N.container) {
        const holder = (current.nodeDOM($head.before(1)) as Element | null)?.querySelector("[data-nbr-content]");
        if (holder) return bus.step?.(holder, down) ?? false;
      }
      return walkFrom(top + (down ? 1 : -1), down);
    };

  let blockedAt = 0;
  let repeating = false;
  let newItem: ((from: number, to: number, joins?: boolean) => void) | null = null;
  const newItemOnEnter: Command = (state, dispatch) => {
    const { $from, $to, empty } = state.selection;
    if (!newItem || $from.depth !== 1 || $from.parent.type !== N.paragraph || $from.index(0) !== state.doc.childCount - 1) return false;
    const starter = state.doc.childCount === 1 && PLACEHOLDERS.has($from.parent.textContent) && $from.pos === $from.start() && $to.pos === $from.end();
    if (!starter && (!empty || $from.parent.content.size)) return false;
    if (!dispatch || repeating) return true;
    if (starter && !empty) dispatch(state.tr.delete($from.pos, $to.pos));
    if (state.doc.childCount > 1) newItem($from.before(1), $from.after(1));
    else newItem($from.start(), $from.start(), starter && !empty);
    return true;
  };
  const isInert = (node: PMNode | null | undefined) => node?.type === N.island && loaded.inert.has(node.attrs.html);
  const isComponent = (node: PMNode | null | undefined) => (node?.type === N.island && !isInert(node)) || node?.type === N.container;
  const offInert = (selection: Selection, doc: PMNode, forward = true): Selection => {
    const node = selection instanceof NodeSelection || selection instanceof BlockSelection ? selection.node : null;
    if (!isInert(node)) return selection;
    return awayFromInert(doc, selection.from, selection.to, forward, isInert) ?? new AllSelection(doc);
  };
  const unseen = (pos: number) => {
    const block = view.nodeDOM(pos);
    if (!(block instanceof HTMLElement)) return false;
    const { top, bottom } = block.getBoundingClientRect();
    if (bottom > 0 && top < window.innerHeight) return false;
    block.scrollIntoView({ block: "nearest" });
    return true;
  };
  const removeSelected: Command = (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof NodeSelection) || !isComponent(selection.node)) return false;
    if (dispatch && unseen(selection.from)) return true;
    if (dispatch && !repeating && rendered(selection.node)) void removeStructure(() => locateComponent(selection.from), undefined, view.nodeDOM(selection.from) as HTMLElement | null);
    return true;
  };
  const removeBlock: Command = (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof BlockSelection)) return false;
    if (dispatch && unseen(selection.from)) return true;
    if (dispatch) {
      const tr = state.tr.deleteSelection();
      const $at = tr.doc.resolve(Math.min(selection.from, tr.doc.content.size));
      const near = Selection.findFrom($at, -1, true) ?? Selection.findFrom($at, 1, true);
      dispatch(near ? tr.setSelection(near) : tr);
    }
    return true;
  };
  const intoBlock: Command = (state, dispatch) => {
    const { selection } = state;
    if (!wholeBlock(selection)) return false;
    if (!dispatch) return true;
    const inside = Selection.findFrom(selection.$to, -1, true);
    if (selection instanceof BlockSelection || selection.$from.nodeAfter!.type === N.container) {
      dispatch(state.tr.setSelection(inside && inside.from >= selection.from ? inside : Selection.near(selection.$to, -1)));
      return true;
    }
    const host = view.nodeDOM(selection.from);
    const last = host instanceof Element ? stopsIn(host).at(-1) : undefined;
    if (!last || !focusStop(last, false)) dispatch(state.tr.setSelection(Selection.near(selection.$to, 1)));
    return true;
  };
  const reveal = (index: number, whole = true) => {
    let element = view.nodeDOM(topPos(view.state.doc, index)) as Element | null;
    while (element && element.parentElement !== view.dom) element = element.parentElement;
    if (!element) return;
    const top = clearTop();
    const rect = element.getBoundingClientRect();
    const bottom = whole ? rect.bottom : rect.top + 40;
    const by = rect.top < top ? rect.top - top : bottom > window.innerHeight - 16 ? Math.min(rect.top - top, bottom - window.innerHeight + 16) : 0;
    if (by) window.scrollBy({ top: by, behavior: "instant" });
  };
  const neighbour = (state: EditorState, index: number, direction: 1 | -1) => {
    let other = index + direction;
    while (state.doc.maybeChild(other) && !rendered(state.doc.child(other))) other += direction;
    const element = state.doc.maybeChild(other) ? (view.nodeDOM(topPos(state.doc, other)) as Element | null) : null;
    return !element || element.closest?.("[data-footnotes]") ? -1 : other;
  };
  const nudges: (1 | -1)[] = [];
  let nudging = false;
  const nudgeRun = () => {
    nudging = true;
    let planned = false;
    const plan = (): Move | null => {
      planned = true;
      nudging = false;
      const direction = nudges[0];
      if (!direction) return null;
      let steps = 0;
      while (nudges[0] === direction) {
        nudges.shift();
        steps++;
      }
      if (nudges.length) nudgeRun();
      const now = view.state;
      const from = now.selection.$from.index(0);
      if (!wholeBlock(now.selection) && now.selection.$to.index(0) !== from) return null;
      let beside = from;
      for (let step = 0; step < steps; step++) {
        const next = neighbour(now, beside, direction);
        if (next < 0) break;
        beside = next;
      }
      return { from, beside, side: direction < 0 ? "before" : "after" };
    };
    void moveStructure(plan, () => {}, true).finally(() => {
      if (planned) return;
      nudges.length = 0;
      nudging = false;
    });
  };
  const moveBy =
    (direction: 1 | -1): Command =>
    (state, dispatch) => {
      if (options.region) return true;
      const { selection } = state;
      const index = selection.$from.index(0);
      if (!wholeBlock(selection) && selection.$to.index(0) !== index) return false;
      if (!dispatch) return true;
      nudges.push(direction);
      if (!nudging) nudgeRun();
      return true;
    };
  const stepBlock =
    (direction: 1 | -1): Command =>
    (state, dispatch) => {
      if (options.region || !wholeBlock(state.selection)) return false;
      let other = neighbour(state, state.selection.$from.index(0), direction);
      while (other >= 0 && isInert(state.doc.child(other))) other = neighbour(state, other, direction);
      if (dispatch && other >= 0) {
        const at = topPos(state.doc, other);
        dispatch(state.tr.setSelection(isComponent(state.doc.child(other)) ? NodeSelection.create(state.doc, at) : new BlockSelection(state.doc.resolve(at))));
        reveal(other);
      }
      return true;
    };
  const removeEmptyRegion: Command = (state, dispatch, current) => {
    if (!inItem || !state.selection.empty || state.doc.childCount !== 1 || !isEmptyParagraph(state.doc.firstChild!)) return false;
    if (!dispatch || repeating || !current) return true;
    const title = bus.titleOf?.(current.dom);
    if (title) {
      title.focus();
      window.getSelection()?.selectAllChildren(title);
      window.getSelection()?.collapseToEnd();
      return true;
    }
    if (current.dom.closest("[role='tabpanel']")) return true;
    if (pendingTimer() && !saving) undo(state, dispatch);
    void removeStructure(() => around("item"), undefined, bus.itemElement?.(view.dom));
    return true;
  };
  const rendered = (node: PMNode) => node.type === N.container || !INVISIBLE.has(loaded.islands.get(node.attrs.html)?.tagName ?? "");
  const islandBeside = ($pos: ResolvedPos, direction: 1 | -1) => {
    const depth = $pos.depth - 1;
    const holder = $pos.node(depth);
    let at = direction < 0 ? $pos.before() : $pos.after();
    for (let index = $pos.index(depth) + direction; index >= 0 && index < holder.childCount; index += direction) {
      const sibling = holder.child(index);
      if (sibling.type !== N.island || isInert(sibling)) break;
      if (direction < 0) at -= sibling.nodeSize;
      if (rendered(sibling)) return at;
      if (direction > 0) at += sibling.nodeSize;
    }
    return -1;
  };
  const selectComponent: Command = (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parentOffset !== 0) return false;
    const depth = $from.depth - 1;
    const holder = $from.node(depth);
    const emptied = holder.type === N.container && holder.childCount === 1 && !$from.parent.content.size;
    const at = emptied ? $from.before(depth) : islandBeside($from, -1);
    if (at < 0) return false;
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, at)).scrollIntoView());
    return true;
  };
  const selectNextComponent: Command = (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size) return false;
    const at = islandBeside($from, 1);
    if (at < 0) return false;
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, at)).scrollIntoView());
    return true;
  };
  const plugins = () => [
    new Plugin({
      appendTransaction: (_transactions, old, state) => {
        const next = offInert(state.selection, state.doc, old.selection.head <= state.selection.from);
        return next === state.selection ? null : state.tr.setSelection(next);
      },
    }),
    keepComponents((typed) => {
      if (Date.now() - blockedAt > 3000) toast("That selection covers a part of the page review mode can't remove, so it was kept.");
      blockedAt = Date.now();
      setTimeout(() => {
        const { selection } = view.state;
        if (selection.empty) return;
        const tr = view.state.tr.setSelection(Selection.near(selection.$from));
        view.dispatch(typed ? tr.insertText(typed) : tr);
      });
    }),
    selectionGuard,
    gapPlugin,
    uidPlugin,
    rules,
    new Plugin({
      props: {
        handleKeyDown(_view, event) {
          repeating = event.repeat;
          return false;
        },
      },
    }),
    keymap({
      "Mod-z": chainCommands(undoAny, () => true),
      "Shift-Mod-z": chainCommands(redoAny, () => true),
      "Mod-y": chainCommands(redoAny, () => true),
      "Mod-b": toggleAll(M.strong!),
      "Mod-i": toggleAll(M.em!),
      "Mod-e": toggleAll(M.code!),
      "Mod-Shift-x": toggleAll(M.strike!),
      "Mod-a": selectWithin,
      "Mod-k": () => {
        toolbar.link(view);
        return true;
      },
      Enter: chainCommands(intoBlock, enterCovered, exitContainer, enterInCell, leaveCode, indentNewline, codeFenceOnEnter, exitEmptyItem, newItemOnEnter, splitListItem(N.list_item!)),
      "Mod-Enter": exitCode,
      "Shift-Enter": chainCommands(exitCode, noBreakHere, (state, dispatch) => {
        dispatch?.(state.tr.replaceSelectionWith(N.hard_break!.create()).scrollIntoView());
        return true;
      }),
      Tab: chainCommands(cellStep(1), insertSpaces, sinkListItem(N.list_item!), () => true),
      "Shift-Tab": chainCommands(cellStep(-1), dedentLine, liftListItem(N.list_item!), () => true),
      Backspace: chainCommands(removeSelected, removeBlock, removeEmptyRegion, selectComponent, keepCovered, keepCode, liftAtStart, headingToText, backspaceIntoAtom, mergeIntoList),
      Delete: chainCommands(removeSelected, removeBlock, selectNextComponent, keepCovered, deleteIntoAtom),
      "Shift-ArrowUp": extendInCell(false),
      "Shift-ArrowDown": extendInCell(true),
      "Shift-ArrowLeft": (state) => inCell(state) > 0 && state.selection.$head.pos === state.selection.$head.start(),
      "Shift-ArrowRight": (state) => inCell(state) > 0 && state.selection.$head.pos === state.selection.$head.end(),
      ArrowRight: leaveMark,
      "Shift-Mod-ArrowDown": moveBy(1),
      "Shift-Mod-ArrowUp": moveBy(-1),
      ArrowDown: chainCommands(stepBlock(1), tableVertical(1), enterTable(1), vertical(true)),
      ArrowUp: chainCommands(stepBlock(-1), tableVertical(-1), enterTable(-1), vertical(false)),
      Escape: (state, dispatch) => {
        void flush(true);
        if (intoBlock(state, dispatch)) return true;
        if (!state.selection.empty && !(state.selection instanceof NodeSelection)) dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, state.selection.head)));
        return true;
      },
    }),
    keymap(baseKeymap),
    history(),
    tableEditing(),
    noCellSelection,
    pickedBlock,
    dropCursor(),
    placeholderPlugin,
    highlightPlugin,
    blankHeaderPlugin,
    new Plugin({
      props: {
        handleDOMEvents: {
          focus: () => {
            focusedAt = Date.now();
            return false;
          },
        },
        handleKeyDown(inner, event) {
          const step = Date.now() - focusedAt < 200 ? motion(event) : null;
          const startward = step && !step.erase && step.direction === "backward" && (step.granularity === "lineboundary" || step.granularity === "word");
          return Boolean(startward) && travel(inner, event, [...bus.members].map((other) => other.view()));
        },
      },
    }),
    stickyMarks,
  ];
  let focusedAt = 0;

  const view: EditorView = new EditorView(
    { mount: root },
    {
      state: (() => {
        const doc = withUids(loaded.doc);
        return EditorState.create({ doc, selection: offInert(Selection.atStart(doc), doc), plugins: plugins() });
      })(),
      nodeViews: nodeViews(loaded, spawn),
      domParser: loaded.parser,
      clipboardParser: clipboardParser,
      transformPasted: (slice) => new Slice(withoutShells(slice.content, OPAQUE), slice.openStart, slice.openEnd),
      transformCopied: (slice) => new Slice(withoutShells(slice.content), slice.openStart, slice.openEnd),
      attributes: { class: "nbr-pm", spellcheck: "false", ...(options.region ? {} : { role: "textbox", "aria-multiline": "true", "aria-label": "Page content" }) },
      handleKeyDown: (_view, event) => menu.key(view, event),
      handleKeyPress: (pressView, event) => {
        const { $from, $to, empty } = pressView.state.selection;
        if (empty || event.metaKey || event.ctrlKey || event.key.length !== 1) return false;
        if ($from.parent.type !== N.code_block || !$from.sameParent($to)) return false;
        pressView.dispatch(pressView.state.tr.insertText(event.key).scrollIntoView());
        return true;
      },
      handlePaste: (pasteView, event) => {
        collapseIfCovering(pasteView);
        const text = event.clipboardData?.getData("text/plain") ?? "";
        if (!inCell(pasteView.state) && pasteView.state.selection.$from.parent.type !== N.code_block) {
          if (event.clipboardData?.getData("text/html") || !MARKDOWN_HINT.test(text)) return false;
          void pasteMarkdown(pasteView, text);
          return true;
        }
        const flat = pasteView.state.selection.$from.parent.type === N.code_block ? text : text.replace(/\s*\r?\n\s*/g, " ").replace(/\t+/g, " ");
        pasteView.dispatch(pasteView.state.tr.insertText(flat).scrollIntoView());
        return true;
      },
      handleTripleClick: (clickView, pos) => {
        const $pos = clickView.state.doc.resolve(pos);
        let scoped = $pos.parent.type === N.code_block;
        for (let depth = $pos.depth; depth > 0; depth--) scoped ||= $pos.node(depth).type === N.table_cell || $pos.node(depth).type === N.table_header;
        if (!scoped || !$pos.parent.inlineContent) return false;
        clickView.dispatch(clickView.state.tr.setSelection(TextSelection.create(clickView.state.doc, ...lineAround($pos))));
        return true;
      },
      handleClickOn: (_view, _pos, _node, _nodePos, event) => {
        const link = (event.target as Element).closest("a");
        if (link) event.preventDefault();
        return false;
      },
      handleDOMEvents: {
        click: (_view, event) => {
          if ((event.target as Element).closest("a")) event.preventDefault();
          return false;
        },
        blur: (_view, event) => {
          if (event.relatedTarget && !pressing) closeGaps();
          schedule(0);
          setTimeout(() => {
            tableBar?.update();
            grip?.update();
            toolbar.update(view);
          });
          return false;
        },
      },
      dispatchTransaction(tr) {
        const old = view.state;
        const before = old.doc;
        const past = tr.getMeta("history$") as { redo: boolean } | undefined;
        const from = past?.redo ? redoCarets : undoCarets;
        const depth = past?.redo ? redoDepth(old) : undoDepth(old);
        const caret = past ? from.get(depth) : undefined;
        const wanted = past?.redo ? caret?.after : caret?.before;
        if (wanted) placeCaret(tr, wanted);
        const state = old.apply(tr);
        view.updateState(state);
        if (past) {
          from.delete(depth);
          if (past.redo) undoCarets.set(undoDepth(state), caret ?? {});
          else redoCarets.set(redoDepth(state), { ...caret, before: caret?.before ?? state.selection.getBookmark() });
        } else if (state.doc !== before && tr.getMeta("addToHistory") !== false) {
          const next = undoDepth(state);
          if (next === depth && next >= 100) undoCarets.clear();
          undoCarets.set(next, { after: state.selection.getBookmark() });
        } else if (tr.docChanged && !sameSize(tr)) {
          undoCarets.clear();
          redoCarets.clear();
        }
        if (state.doc !== before && !tr.getMeta("nbr-sync")) {
          const undone = past?.redo === false;
          rewind = undone ? (rewind ?? true) : null;
          const redone = past?.redo === true;
          if (redone) bus.redos.pop();
          else if (!undone) bus.redos.length = 0;
          redoing = redone;
          bus.edits++;
          bus.last = view;
          schedule();
          const caret = view.hasFocus() && state.selection.empty && !state.selection.$from.parentOffset ? view.dom.ownerDocument.getSelection() : null;
          if (caret?.isCollapsed && caret.anchorNode) caret.collapse(caret.anchorNode, caret.anchorOffset);
        }
        toolbar.update(view);
        tableBar?.update();
        grip?.update();
        menu.update(view, tr);
      },
    },
  );
  tableBar = createTableAdders(view);
  if (!options.region)
    grip = createGrip(
      view,
      () => void (removeSelected(view.state, view.dispatch) || removeBlock(view.state, view.dispatch)),
      (from, beside, side, landed) => moveStructure(() => ({ from, beside, side }), landed),
    );
  captureBaseline(view.state.doc);

  let scheduled = false;
  const pendingTimer = () => scheduled;
  const fileIds = () => {
    const ids = [...files];
    view.state.doc.descendants((node) => {
      const source = parseSrc(node.attrs.src ?? null);
      if (source) ids.push(source.file);
      return true;
    });
    return ids;
  };

  function schedule(delay = 600) {
    clearTimeout(timer);
    scheduled = true;
    timer = setTimeout(() => (view.composing ? schedule(delay) : void flush(true)), delay);
  }

  function closeGaps(all = true) {
    const { from, to } = view.state.selection;
    const open = mergeGaps(view.state.doc).filter(([start, end]) => all || from < start || to > end);
    if (!open.length) return;
    const tr = view.state.tr;
    for (const [start, end] of open.reverse()) {
      tr.delete(start, end);
      if (from >= start && from <= end) tr.setSelection(Selection.near(tr.doc.resolve(start), -1));
    }
    view.dispatch(tr);
  }

  const settleGaps = () => {
    if (!view.hasFocus()) return void (document.activeElement !== document.body && closeGaps());
    const top = () => view.coordsAtPos(view.state.selection.head).top;
    const was = top();
    closeGaps(false);
    window.scrollBy(0, top() - was);
  };
  releases.add(settleGaps);

  function computeOps(doc: PMNode): Op[] | string {
    const ops: Op[] = [];
    const visit = (parent: PMNode, key: string): string | undefined => {
      const base = baselines.get(key);
      if (!base) return undefined;
      const current: PMNode[] = [];
      parent.forEach((child) => current.push(child));
      const filled = current.some((child) => !isBlank(child));
      const unchanged = current.map((child) => {
        const original = base.nodes.get(child.attrs.uid);
        const source = original && parseSrc(original.attrs.src);
        if (filled && source && source.start === source.end) return null;
        return original && sameUnit(original, child) ? child.attrs.uid : null;
      });
      const pairs = lcs(base.uids, unchanged);
      const boundaries: [number, number][] = [[-1, -1], ...pairs, [base.uids.length, current.length]];
      for (let k = 0; k < boundaries.length - 1; k++) {
        const [bi, ci] = boundaries[k]!;
        const [bj, cj] = boundaries[k + 1]!;
        const baseSegment = base.uids.slice(bi + 1, bj).map((uid) => base.nodes.get(uid)!);
        const currentSegment = current.slice(ci + 1, cj).filter((node) => !isBlank(node));
        if (!baseSegment.length && !currentSegment.length) continue;
        if ([...baseSegment, ...currentSegment].some((node) => node.type === N.island || node.type === N.container)) {
          const containers = [...baseSegment, ...currentSegment].filter((node) => node.type === N.container || node.type === N.island);
          const onlyKept = containers.every((node) => baseSegment.some((other) => other.attrs.html === node.attrs.html) && currentSegment.some((other) => other.attrs.html === node.attrs.html));
          if (!onlyKept) return "Components can't be moved or removed from review mode yet.";
        }
        const sources = baseSegment.map((node) => parseSrc(node.attrs.src));
        if (sources.some((source) => !source))
          return "Part of this change can't be traced back to the source file.";
        if (sources.length && !currentSegment.length && sources.every((source) => source!.start === source!.end)) continue;
        if (sources.length) {
          const file = sources[0]!.file;
          if (sources.some((source) => source!.file !== file)) return "This change spans two source files.";
          ops.push({
            file,
            replace: sources.map((source) => [source!.start, source!.end]),
            before: baseSegment.map(toMdast),
            after: currentSegment.map(toMdast),
            sent: currentSegment,
            key,
          });
        } else {
          const left = bi >= 0 ? base.nodes.get(base.uids[bi]!) : undefined;
          const right = bj < base.uids.length ? base.nodes.get(base.uids[bj]!) : undefined;
          let leftSrc = left && parseSrc(left.attrs.src);
          const rightSrc = right && parseSrc(right.attrs.src);
          let leftNode = left;
          let skip = 0;
          if (!leftSrc && !rightSrc)
            for (let back = bi; back >= 0; back--) {
              const candidate = base.nodes.get(base.uids[back]!);
              const source = candidate && parseSrc(candidate.attrs.src);
              if (source) {
                leftSrc = source;
                leftNode = candidate;
                break;
              }
              if (!candidate || !isComponent(candidate)) break;
              if (!INVISIBLE.has(loaded.islands.get(candidate.attrs.html)?.tagName ?? "")) skip++;
            }
          const anchorNode = leftSrc ? leftNode! : rightSrc ? right! : undefined;
          const anchorSrc = leftSrc ?? rightSrc;
          if ((!anchorNode || !anchorSrc) && key === "doc" && cj === current.length && !options.region) {
            const file = fileIds()[0];
            if (file === undefined) return "There's nothing mapped on this page to save next to.";
            ops.push({ file, replace: [], anchor: { start: -1, end: -1, side: "after", node: { type: "eof" } }, before: [], after: currentSegment.map(toMdast), sent: currentSegment });
            continue;
          }
          if (!anchorNode || !anchorSrc) return "A new block here has nothing next to it in the source to attach to.";
          const side = leftSrc ? "after" : "before";
          ops.push({
            file: anchorSrc.file,
            replace: [],
            anchor: { start: anchorSrc.start, end: anchorSrc.end, side, node: toMdast(anchorNode), ...(skip ? { skip } : {}) },
            before: [],
            after: currentSegment.map(toMdast),
            sent: currentSegment,
            anchorUid: anchorNode.attrs.uid,
          });
        }
      }
      for (const child of current) if (child.type === N.container) {
        const failure = visit(child, child.attrs.html);
        if (failure) return failure;
      }
      return undefined;
    };
    const failure = visit(doc, "doc");
    return failure ?? ops;
  }

  const flush = (lazy = false) => takeTurn(bus, () => save(lazy));

  async function save(lazy: boolean): Promise<void> {
    clearTimeout(timer);
    scheduled = false;
    if (mergeGaps(view.state.doc).length) {
      if (lazy) {
        scheduled = true;
        return;
      }
      closeGaps();
      clearTimeout(timer);
      scheduled = false;
    }
    let doc = view.state.doc;
    let ops = computeOps(doc);
    if (typeof ops === "string") {
      if (ops !== lastFailure) toast(`${ops} Undoing that change.`);
      lastFailure = ops;
      for (let step = 0; step < 50 && typeof ops === "string"; step++) {
        if (!undo(view.state, view.dispatch)) break;
        doc = view.state.doc;
        ops = computeOps(doc);
      }
      clearTimeout(timer);
      if (typeof ops === "string") {
        await reloadFromServer();
        return;
      }
    }
    lastFailure = "";
    const rewound = rewind;
    const redone = redoing;
    rewind = null;
    redoing = false;
    if (!ops.length) return;
    saving = (async () => {
      const byFile = new Map<number, Op[]>();
      for (const op of ops) byFile.set(op.file, [...(byFile.get(op.file) ?? []), op]);
      for (const [file, fileOps] of byFile) {
        const result = await post("apply", {
          file,
          rev: bases.get(file),
          ops: fileOps.map(({ replace, anchor, before, after }) => ({ replace, anchor, before, after })),
          rewind: rewound ?? undefined,
        });
        bus.record(result, view, redone);
        if (result.status === "saved" && typeof result.rev === "string") bases.set(file, result.rev);
        if (result.status !== "saved") {
          if (result.status === "stale") {
            toast("This page changed on disk, so your last edit wasn't saved. Showing the latest.");
            await reloadFromServer();
            return;
          }
          if (result.status === "error") {
            toast("The dev server couldn't save your last edit. Showing the file as it is.");
            await reloadFromServer();
            return;
          }
          toast("That edit can't be written as Markdown, so it was undone.");
          await reloadFromServer();
          return;
        }
        if (result.partial) {
          toast("Part of that edit can't be written as Markdown, so that part was undone.");
          await reloadFromServer();
          return;
        }
        const outside = result.outside as SaveResult[];
        const saved = result.ops as SaveResult[];
        syncSources(file, [], outside);
        syncSources(file, fileOps, saved);
        for (const results of [outside, saved]) {
          moveInside(file, results);
          fields.shift(file, results);
          for (const other of bus.members) if (other !== member) other.shift(file, results);
        }
        if (outside.length) options.onMerged?.();
      }
      captureBaselineFrom(doc);
      options.onSaved?.();
    })();
    try {
      await saving;
    } finally {
      saving = null;
    }
  }

  const pendingSrc = new Map<string, string | null>();

  function syncSources(file: number, ops: Op[], results: SaveResult[]) {
    const shiftFor = (offset: number) => results.filter((result) => result.end <= offset).reduce((sum, result) => sum + result.delta, 0);
    const sentUids = new Map<string, string>();
    const deleted = results.filter((result) => !result.ranges.length && result.end > result.start);
    ops.forEach((op, index) => {
      const result = results.find((candidate) => candidate.op === index)!;
      const skipped: (PMNode | "skip")[] = Array.from({ length: op.anchor?.skip ? Math.max(0, result.ranges.length - 1 - op.sent.length) : 0 }, () => "skip");
      const nodes = op.anchor ? (op.anchor.side === "after" ? [null, ...skipped, ...op.sent] : [...op.sent, null]) : op.sent;
      nodes.forEach((node, k) => {
        const range = result.ranges[k];
        if (!range || node === "skip") return;
        const uid = node ? node.attrs.uid : op.anchorUid!;
        sentUids.set(uid, `${file}:${range[0]}-${range[1]}`);
      });
    });
    const tr = view.state.tr;
    view.state.doc.descendants((node, pos) => {
      if (!node.type.spec.attrs?.uid || !node.attrs.uid) return true;
      const updated = sentUids.get(node.attrs.uid);
      const source = parseSrc(node.attrs.src);
      let next: string | null | undefined;
      if (updated !== undefined) next = updated;
      else if (source && source.file === file && deleted.some((result) => source.start >= result.start && source.end <= result.end)) next = null;
      else if (source && source.file === file && source.start === source.end && results.some((result) => result.start === source.start && result.end === source.start && result.ranges.length)) next = null;
      else if (source && source.file === file) {
        const shift = shiftFor(source.start);
        if (shift) next = `${file}:${source.start + shift}-${source.end + shift}`;
      }
      if (next !== undefined && next !== node.attrs.src) {
        tr.setNodeMarkup(pos, null, { ...node.attrs, src: next });
        pendingSrc.set(node.attrs.uid, next);
      }
      return node.type === N.container || node.type.name === "doc";
    });
    ops.forEach((op, index) => {
      const slot = results.find((candidate) => candidate.op === index)?.slot;
      if (slot === undefined || !op.key) return;
      const stamp = (parent: PMNode, pos: number) => {
        const only = parent.childCount === 1 ? parent.firstChild! : undefined;
        if (only?.type !== N.paragraph || !only.attrs.uid) return;
        tr.setNodeMarkup(pos, null, { ...only.attrs, src: `${file}:${slot}-${slot}` });
        pendingSrc.set(only.attrs.uid, `${file}:${slot}-${slot}`);
      };
      if (op.key === "doc") stamp(view.state.doc, 0);
      else
        view.state.doc.descendants((node, pos) => {
          if (node.type === N.container && node.attrs.html === op.key) stamp(node, pos + 1);
          return node.type === N.container;
        });
    });
    if (tr.docChanged || tr.steps.length) view.dispatch(tr.setMeta("addToHistory", false).setMeta("nbr-sync", true));
  }

  function captureBaselineFrom(sentDoc: PMNode) {
    const visit = (parent: PMNode, key: string) => {
      const entry: Baseline = { uids: [], nodes: new Map() };
      parent.forEach((child) => {
        const src = pendingSrc.get(child.attrs.uid);
        const node = src !== undefined ? child.type.create({ ...child.attrs, src }, child.content, child.marks) : child;
        if (!node.attrs.src && !MAPPED_TYPES.has(node.type.name)) return;
        entry.uids.push(child.attrs.uid);
        entry.nodes.set(child.attrs.uid, node);
        if (child.type === N.container) visit(child, child.attrs.html);
      });
      baselines.set(key, entry);
    };
    baselines.clear();
    visit(sentDoc, "doc");
    pendingSrc.clear();
  }

  async function reloadFromServer() {
    if (options.region) return bus.reloadAll();
    const hold = held === null;
    if (hold) setHeld([]);
    try {
      for (const until = Date.now() + 8000; Date.now() < until; ) {
        if (await reload(await fetchPage())) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      location.reload();
    } finally {
      if (hold) setHeld(null);
    }
  }
  if (!options.bus) bus.reloadAll = reloadFromServer;

  function applyShift(file: number, results: SaveResult[]) {
    syncSources(file, [], results);
    for (const entry of baselines.values())
      for (const [uid, node] of entry.nodes) {
        const src = pendingSrc.get(uid);
        if (src !== undefined) entry.nodes.set(uid, node.type.create({ ...node.attrs, src }, node.content, node.marks));
      }
    pendingSrc.clear();
  }

  const fields = createFields({
    post,
    toast,
    onSaved: options.onSaved,
    region: options.region,
    bus,
    doubted,
    bases,
    files: fileIds,
    root: () => view.dom as HTMLElement,
    removeItem: (at, element) => removeStructure(() => ({ ...at(), within: "item", up: 0 }), element, bus.itemElement?.(element)),
  });

  let readyNow: Promise<void> = Promise.resolve();
  let attached: Promise<void> = Promise.resolve();

  let inside: Inside | null = null;
  let inItem = false;
  const findInside = () => {
    inside = null;
    view.state.doc.descendants((node, pos) => {
      const source = inside ? null : parseSrc(node.attrs.src ?? null);
      if (source) inside = { file: source.file, at: source.start, up: view.state.doc.resolve(pos).depth };
      return !inside && node.type === N.container;
    });
  };
  const moveInside = (file: number, results: SaveResult[]) => {
    if (!inside || inside.file !== file) return;
    const { at } = inside;
    const from = results.find((result) => result.start <= at && result.end > at)?.start ?? at;
    inside = { ...inside, at: from + results.filter((result) => result.end <= from).reduce((sum, result) => sum + result.delta, 0) };
  };

  const member: BusMember = {
    shift: (file, results) => {
      applyShift(file, results);
      moveInside(file, results);
      fields.shift(file, results);
    },
    relocate: (file, to) => {
      const tr = view.state.tr;
      view.state.doc.descendants((node, pos) => {
        const source = node.type.spec.attrs?.uid ? parseSrc(node.attrs.src ?? null) : null;
        const src = source?.file === file ? `${file}:${to(source.start)}-${to(source.end)}` : null;
        if (src && src !== node.attrs.src) tr.setNodeAttribute(pos, "src", src);
      });
      if (tr.steps.length) view.dispatch(tr.setMeta("addToHistory", false).setMeta("nbr-sync", true));
      const { plugins } = view.state;
      view.updateState(view.state.reconfigure({ plugins: plugins.filter((plugin) => (plugin as unknown as { key: string }).key !== "history$") }).reconfigure({ plugins }));
      undoCarets.clear();
      redoCarets.clear();
      captureBaseline(view.state.doc);
      findInside();
      fields.relocate(file, to);
    },
    inside: () => inside,
    repeats: (file) => repeated.has(file),
    hold: fields.hold,
    flush: async () => {
      await flush();
      await fields.flush();
    },
    busy: () => Boolean(saving) || pendingTimer() || fields.busy(),
    view: () => view,
    undo: () => undoAny(view.state, view.dispatch),
    redo: () => redoAny(view.state, view.dispatch),
    ready: () => Promise.all([readyNow, attached]).then(() => {}),
  };
  bus.members.add(member);
  findInside();

  async function reload(html: string, since?: number): Promise<boolean> {
    const fresh = new DOMParser().parseFromString(html, "text/html");
    const stamps = [...fresh.querySelectorAll("[data-nbr]")];
    if (!stamps.length) return true;
    let holder: Element | null = stamps[0]!.parentElement;
    while (holder && !stamps.every((stamp) => holder!.contains(stamp))) holder = holder.parentElement;
    while (holder?.closest("[data-nbr-wrapper], [data-nbr-decoration]")) holder = holder.closest("[data-nbr-wrapper], [data-nbr-decoration]")!.parentElement;
    if (!holder) return true;
    const scratch = document.createElement("article");
    scratch.innerHTML = holder.innerHTML;
    const fileIds = stampFiles(fresh);
    const [freshUnits, entries] = await Promise.all([post("units", { files: fileIds }), fields.fetchEntries(fileIds)]);
    if (view.isDestroyed) return true;
    if (since !== undefined && (since !== bus.edits + activity || held !== null || dragging)) return false;
    const revs = (freshUnits.revs as Record<string, string> | undefined) ?? {};
    if (stampsOf(fresh).some(([file, rev]) => revs[file!] !== rev)) return false;
    noteBases(fresh);
    const before = view.state.selection;
    const { $head, $anchor } = before;
    const oldIndex = $head.index(0);
    const offset = $head.pos - $head.posAtIndex(oldIndex, 0);
    const span = before instanceof TextSelection && $anchor.index(0) === oldIndex ? $anchor.pos - $head.pos : 0;
    const oldText = view.state.doc.maybeChild(oldIndex)?.textContent ?? "";
    const picked = wholeBlock(before) ? before.$from.nodeAfter! : null;
    const words = (child: PMNode) => (child.type === N.island ? plain.get(child.attrs.html) : child.textContent);
    const told = picked ? words(picked) : "";
    const same = (child: PMNode) => child.type === picked!.type && words(child) === told;
    const loose = (child: PMNode) => child.type === picked!.type && (isComponent(child) ? rendered(child) : child.textContent === picked!.textContent);
    const ranks = [same, loose].map((alike) => {
      let rank = 0;
      if (picked) view.state.doc.forEach((child, _offset, childIndex) => void (childIndex < before.$from.index(0) && alike(child) && rank++));
      return [alike, rank] as const;
    });
    const scroll = window.scrollY;
    codeUnits = (freshUnits.code as CodeUnit[] | undefined) ?? [];
    repeated = repeatedFiles(scratch);
    loaded = loadDocument(scratch, codeUnits);
    plain = islandText();
    scratch.replaceChildren();
    const doc = withUids(loaded.doc);
    let index = -1;
    let best = Number.POSITIVE_INFINITY;
    doc.forEach((child, _offset, childIndex) => {
      if (child.textContent === oldText && (oldText || child.isTextblock) && Math.abs(childIndex - oldIndex) < best) {
        best = Math.abs(childIndex - oldIndex);
        index = childIndex;
      }
    });
    if (index === -1 && doc.childCount === view.state.doc.childCount && doc.maybeChild(oldIndex)?.isTextblock) index = oldIndex;
    const found = index !== -1;
    if (!found) index = Math.max(0, Math.min(oldIndex, doc.childCount) - 1);
    let pos = 0;
    for (let child = 0; child < Math.min(index, doc.childCount); child++) pos += doc.child(child).nodeSize;
    const end = pos + doc.child(index).nodeSize - 1;
    const target = Math.min(found ? Math.min(pos + Math.max(0, offset), end) : end, doc.content.size);
    let whole = -1;
    if (picked)
      for (const [alike, rank] of ranks) {
        let left = rank;
        if (whole < 0)
          doc.forEach((child, at) => {
            if (whole < 0 && alike(child) && left-- === 0) whole = at;
          });
      }
    const ranged = found && span && target === pos + offset && target + span > pos && target + span <= end;
    const selection =
      whole >= 0
        ? before instanceof BlockSelection
          ? new BlockSelection(doc.resolve(whole))
          : NodeSelection.create(doc, whole)
        : ranged
          ? TextSelection.between(doc.resolve(target + span), doc.resolve(target))
          : Selection.near(doc.resolve(target), found ? 1 : -1);
    const page = document.documentElement;
    page.setAttribute("data-nbr-still", "");
    requestAnimationFrame(() => requestAnimationFrame(() => page.removeAttribute("data-nbr-still")));
    const carry = options.carry?.(view.dom);
    view.update({ ...view.props, nodeViews: nodeViews(loaded, spawn), domParser: loaded.parser, state: EditorState.create({ doc, selection: offInert(selection, doc, found), plugins: plugins() }) });
    undoCarets.clear();
    redoCarets.clear();
    window.scrollTo({ top: scroll });
    captureBaseline(view.state.doc);
    findInside();
    document.dispatchEvent(new Event("nimbus:remount"));
    carry?.();
    fields.mount(entries);
    options.onSaved?.();
    return true;
  }

  type UnitSource = { file: number; start: number; end: number; side: "after" | "before"; skip?: number; between?: number };
  const sourceAround = (parent: PMNode, last: number, next: number): UnitSource | "blocked" | null => {
    let after: ReturnType<typeof parseSrc> = null;
    let between = 0;
    let skip = 0;
    let blocked = false;
    for (let index = last; index >= 0 && !after; index--) {
      const child = parent.child(index);
      if (isInert(child)) {
        blocked = true;
        break;
      }
      after = parseSrc(child.attrs.src ?? null);
      if (after || (child.type !== N.island && child.type !== N.container)) continue;
      between++;
      if (!INVISIBLE.has(loaded.islands.get(child.attrs.html)?.tagName ?? "")) skip++;
    }
    let before: ReturnType<typeof parseSrc> = null;
    for (let index = next; index < parent.childCount && !before; index++) {
      const child = parent.child(index);
      if (isInert(child) || (blocked && index > next)) {
        blocked = true;
        break;
      }
      before = parseSrc(child.attrs.src ?? null);
    }
    if (after) return { ...after, side: "after", skip, between };
    if (before) return { ...before, side: "before" };
    return blocked ? "blocked" : null;
  };

  const unitSource = (state: EditorState, at?: number): UnitSource | "blocked" | null => {
    const $from = at === undefined ? state.selection.$from : state.doc.resolve(at);
    if ($from.parent.type.name === "doc" || $from.parent.type === N.container) return sourceAround($from.parent, $from.index() - 1, $from.index());
    for (let depth = $from.depth; depth >= 1; depth--) {
      const parent = $from.node(depth - 1);
      if (parent.type.name !== "doc" && parent.type !== N.container) continue;
      return sourceAround(parent, $from.index(depth - 1), $from.index(depth - 1) + 1);
    }
    return null;
  };

  const regionSource = (): UnitSource | null => {
    if (!options.region) return null;
    for (const node of baselines.get("doc")?.nodes.values() ?? []) {
      const source = parseSrc(node.attrs.src);
      if (source) return { ...source, side: "after" };
    }
    return null;
  };

  const ownerOf = (node: Node) => {
    const owners = [...bus.members].map((other) => other.view()).filter((candidate) => candidate.dom.contains(node));
    return owners.find((candidate) => !owners.some((other) => other !== candidate && candidate.dom.contains(other.dom)));
  };

  type Added = { file: number; start: number; end: number };
  type AddedText = { target: EditorView; pos: number; node: PMNode; start: number };
  const findAdded = (added: Added) => {
    let first: AddedText | null = null;
    for (const other of bus.members) {
      const target = other.view();
      target.state.doc.descendants((node, pos) => {
        const source = node.isTextblock ? parseSrc(node.attrs.src ?? null) : null;
        if (!source || source.file !== added.file || source.start < added.start || source.end > added.end) return;
        if (!first || source.start < first.start) first = { target, pos, node, start: source.start };
      });
    }
    return first as AddedText | null;
  };

  const findSource = (source: { file: number; start: number; end: number }) => {
    const wanted = `${source.file}:${source.start}-${source.end}`;
    for (const other of bus.members) {
      const target = other.view();
      let found: { node: PMNode; pos: number } | null = null;
      target.state.doc.descendants((node, pos) => {
        if (!found && node.attrs.src === wanted) found = { node, pos };
        return !found;
      });
      if (found) return { target, ...(found as { node: PMNode; pos: number }) };
    }
    return null;
  };

  const componentsAfter = (source: { file: number; start: number; end: number }) => {
    const found = findSource(source);
    if (!found) return 0;
    const $pos = found.target.state.doc.resolve(found.pos);
    let count = 0;
    for (let index = $pos.index() + 1; index < $pos.parent.childCount; index++) {
      const sibling = $pos.parent.child(index);
      if (sibling.attrs.src || (sibling.type !== N.island && sibling.type !== N.container)) break;
      count++;
    }
    return count;
  };

  const caretAfterSource = (source: UnitSource, before: number) => {
    const found = findSource(source);
    if (found) {
      const { target, node, pos } = found;
      let at = pos;
      if (source.side === "after") at = pos + node.nodeSize;
      const $pos = target.state.doc.resolve(pos);
      const added = source.side === "after" ? componentsAfter(source) - before : 0;
      if (source.side === "after" && added < 1) return false;
      const skip = (source.between ?? 0) + added;
      for (let index = $pos.index() + 1; index <= $pos.index() + skip && index < $pos.parent.childCount; index++) at += $pos.parent.child(index).nodeSize;
      const tr = target.state.tr.insert(at, N.paragraph!.create()).setMeta("addToHistory", false);
      target.focus();
      target.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
      return true;
    }
    return false;
  };

  async function focusAfterInsert(added: Added | null, anchor: UnitSource, before: number) {
    for (let attempt = 0; attempt < 160 && bus.members.size; attempt++) {
      const hit = added && findAdded(added);
      if (hit) {
        const { target, pos, node } = hit;
        const line = target.nodeDOM(pos);
        const panel = line instanceof Element ? line.closest("[role='tabpanel']") : null;
        if (panel?.id) (document.querySelector(`[role='tab'][aria-controls='${CSS.escape(panel.id)}']`) as HTMLElement | null)?.click();
        const body = line instanceof Element ? line.closest(".nbr-pm, [data-nbr-content]") : null;
        const title = body ? bus.titleOf?.(body) : null;
        if (title) {
          title.focus();
          window.getSelection()?.selectAllChildren(title);
        } else if (!target.isDestroyed) {
          target.focus();
          target.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, pos + 1, pos + 1 + node.content.size)).scrollIntoView());
        }
        return;
      }
      if (!added && caretAfterSource(anchor, before)) {
        const focusedView = document.activeElement && ownerOf(document.activeElement);
        const owner = [...bus.members].find((other) => other.view() === focusedView);
        await Promise.race([owner?.ready(), new Promise((resolve) => setTimeout(resolve, 2000))]);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  const point = ({ from, to, count, shift }: Click, early: boolean) => {
    const hit = document.elementFromPoint(from.x, from.y) as HTMLElement | null;
    const control = hit?.closest<HTMLElement>(".nbr-bin, button, summary, [role='tab']");
    const inner = [...bus.members].map((other) => other.view()).filter((candidate) => candidate.dom.contains(hit));
    const under = inner.find((candidate) => !inner.some((other) => other !== candidate && candidate.dom.contains(other.dom)));
    if (control && (under || control.matches(".nbr-bin"))) {
      if (early) return;
      if (under) control.focus();
      control.click();
      if (count === 2) control.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
      return;
    }
    if (!hit || !under) return;
    const title = hit.closest<HTMLElement>("[data-nbr-prop]");
    const host = title?.isContentEditable ? title : hit.isContentEditable ? under.dom : null;
    const caretAt = (at: Spot) => {
      const caret = document.caretRangeFromPoint(at.x, at.y);
      return caret && host?.contains(caret.startContainer) ? ([caret.startContainer, caret.startOffset] as const) : null;
    };
    const first = caretAt(from);
    const chosen = window.getSelection();
    if (!host || !first || !chosen) return;
    let ends = [first, caretAt(to) ?? first] as const;
    if (count === 2 && first[0] instanceof Text) {
      const text = first[0].data;
      const word = /[\p{L}\p{N}_]/u;
      let [left, right] = [first[1], first[1]];
      while (left > 0 && word.test(text[left - 1]!)) left--;
      while (right < text.length && word.test(text[right]!)) right++;
      if (left === right && right < text.length) right++;
      ends = [
        [first[0], left],
        [first[0], right],
      ];
    }
    if (host === title) title.focus();
    else under.focus();
    if (count > 2 && host === title) chosen.selectAllChildren(title);
    else if (shift) chosen.extend(ends[1][0], ends[1][1]);
    else chosen.setBaseAndExtent(ends[0][0], ends[0][1], ends[1][0], ends[1][1]);
    if (host === title || !chosen.anchorNode || !chosen.focusNode) return;
    const { doc } = under.state;
    const $anchor = doc.resolve(under.posAtDOM(chosen.anchorNode, chosen.anchorOffset));
    const $head = doc.resolve(under.posAtDOM(chosen.focusNode, chosen.focusOffset));
    under.dispatch(under.state.tr.setSelection(count > 2 ? TextSelection.create(doc, ...lineAround($anchor)) : TextSelection.between($anchor, $head)));
  };
  const toEdge = (key: KeyboardEventInit & { key: string }) => {
    const edge = MAC ? key.metaKey && !key.ctrlKey && (key.key === "ArrowUp" || key.key === "ArrowDown") : key.ctrlKey && (key.key === "Home" || key.key === "End");
    if (!edge || key.shiftKey || key.altKey) return false;
    const down = key.key === "ArrowDown" || key.key === "End";
    const { doc } = view.state;
    view.focus();
    view.dispatch(view.state.tr.setSelection(down ? Selection.atEnd(doc) : Selection.atStart(doc)));
    window.scrollTo({ top: down ? document.documentElement.scrollHeight : 0, behavior: "instant" });
    return true;
  };
  const edgeKey = (event: KeyboardEvent) => {
    if (held !== null || !toEdge(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  if (!options.region) {
    onPoint = (click) => point(click, true);
    onEdge = toEdge;
    root.addEventListener("keydown", edgeKey, true);
  }

  const replay = (items: Held[]) => {
    for (const [index, queued] of items.entries()) {
      if (held !== null) {
        held.push(...items.slice(index));
        return;
      }
      let item = queued;
      if ("key" in item && clipKey(item.key)) {
        const cut = item.key.key.toLowerCase() === "x";
        const text = window.getSelection()?.toString() ?? "";
        copied = null;
        if (!text || document.execCommand(cut ? "cut" : "copy")) continue;
        void navigator.clipboard?.writeText(text).catch(() => {});
        copied = { paste: text, html: "" };
        if (!cut) continue;
        item = { key: { key: "Backspace" } };
      }
      if ("key" in item && onEdge?.(item.key)) continue;
      const field = document.activeElement as HTMLElement | null;
      const titled = Boolean(field?.hasAttribute("data-nbr-prop") && field.isContentEditable);
      const nudge = !titled && "key" in item && (item.key.metaKey || item.key.ctrlKey) && item.key.shiftKey && (item.key.key === "ArrowUp" || item.key.key === "ArrowDown");
      if (moving && !nudge) {
        parked.push(...items.slice(index));
        return;
      }
      if ("click" in item) {
        point(item.click, false);
        continue;
      }
      if ("run" in item) {
        item.run();
        continue;
      }
      const button = titled ? null : field?.closest<HTMLElement>("button, summary, [role='tab']");
      if (button && "key" in item) {
        if (item.key.key === "Enter" || item.key.key === " ") button.click();
        else button.dispatchEvent(new KeyboardEvent("keydown", { ...item.key, bubbles: true, cancelable: true }));
        continue;
      }
      if (titled && field) {
        if ("paste" in item) document.execCommand("insertText", false, (item.after && copied ? copied : item).paste.replace(/\s*[\r\n]+\s*/g, " "));
        else if (item.key.key.length === 1 && !item.key.metaKey && !item.key.ctrlKey && !item.key.altKey) document.execCommand("insertText", false, item.key.key);
        else if (field.dispatchEvent(new KeyboardEvent("keydown", { ...item.key, bubbles: true, cancelable: true }))) {
          const step = motion(item.key);
          const chosen = window.getSelection();
          if (step && chosen) {
            if (!step.erase || chosen.isCollapsed) chosen.modify(step.erase || item.key.shiftKey ? "extend" : "move", step.direction, step.granularity);
            if (step.erase) document.execCommand("delete");
          }
        }
        continue;
      }
      const focused = [...bus.members].map((other) => other.view()).filter((candidate) => candidate.dom.contains(document.activeElement));
      const target = focused.find((candidate) => !focused.some((other) => other !== candidate && candidate.dom.contains(other.dom)));
      if (!target) return;
      if ("paste" in item) {
        const { paste, html } = item.after && copied ? copied : item;
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", paste);
        if (html) clipboardData.setData("text/html", html);
        const pasted = new ClipboardEvent("paste", { clipboardData });
        if (html) target.pasteHTML(html, pasted);
        else target.pasteText(paste, pasted);
        continue;
      }
      const { key } = item;
      const plain = key.key.length === 1 && !key.metaKey && !key.ctrlKey && !key.altKey;
      if (plain) {
        const { from, to } = target.state.selection;
        if (!target.someProp("handleTextInput", (handler) => handler(target, from, to, key.key, () => target.state.tr.insertText(key.key, from, to))))
          target.dispatch(target.state.tr.insertText(key.key, from, to).scrollIntoView());
        continue;
      }
      const event = new KeyboardEvent("keydown", { ...key, bubbles: true, cancelable: true });
      if (target.someProp("handleKeyDown", (handler) => handler(target, event))) continue;
      const views = [...bus.members].map((other) => other.view());
      if (!travel(target, key, views) && MAC && (key.key === "Home" || key.key === "End")) window.scrollTo({ top: key.key === "Home" ? 0 : document.documentElement.scrollHeight });
    }
  };

  async function insertStructure(from: number, to: number, body: (anchor: UnitSource) => Record<string, unknown>, placeholder: string | null, title: string | null = null) {
    if (held !== null) return;
    setHeld([]);
    let preview: HTMLElement | null = null;
    try {
      const tr = view.state.tr;
      const { at, removed } = clearSlash(tr, from, to);
      view.dispatch(tr);
      const redirected = removed || !view.state.selection.eq(tr.selection);
      preview = title && placeholder ? (bus.preview?.(view.dom, title, placeholder) ?? null) : null;
      const heading = preview?.querySelector("[data-nbr-preview='title']");
      if (heading) {
        (view.dom as HTMLElement).blur();
        let typed = "";
        onHeld = (item) => {
          const key = plainKey(item);
          if (key === null) return void (onHeld = null);
          typed += key;
          heading.setAttribute("data-nbr-preview", "typed");
          heading.firstElementChild!.textContent = typed;
        };
      }
      await flush();
      const near = redirected ? null : unitSource(view.state);
      const found = near ?? unitSource(view.state, Math.min(at, view.state.doc.content.size));
      if (found === "blocked") {
        toast("A new block here has nothing next to it in the source to attach to.");
        return;
      }
      const anchor = found ?? regionSource();
      if (!anchor) {
        toast("Write a line of text first, then add this after it.");
        return;
      }
      const following = anchor.side === "after" ? componentsAfter(anchor) : 0;
      const result = await post("component", { file: anchor.file, ...body(anchor) });
      if (result.status !== "saved") {
        if (result.status === "stale") toast("This page changed on disk. Showing the latest.");
        else toast("That couldn't be added here.");
        await bus.reloadAll();
        return;
      }
      bus.record(result);
      await bus.reloadAll();
      const moved = result.anchor as { start: number; end: number } | undefined;
      const added = result.added as { start: number; end: number } | undefined;
      if (!bus.members.size) return;
      await focusAfterInsert(placeholder && added ? { file: anchor.file, ...added } : null, moved ? { ...anchor, ...moved } : anchor, following);
    } finally {
      preview?.remove();
      const items = held!;
      if (!items.length) setHeld(null);
      else if (document.activeElement?.hasAttribute("data-nbr-prop")) {
        setHeld(null);
        replay(items);
      } else
        setTimeout(() => {
          setHeld(null);
          replay(items);
        }, 30);
    }
  }

  type Removal = { file: number; start: number; end: number } & ({ within: "item" | "component"; up: number } | { side: "after" | "before"; skip: number });

  const around = (within: "item" | "component"): Removal | null => (inside ? { file: inside.file, start: inside.at, end: inside.at, within, up: inside.up } : null);

  const locateComponent = (pos: number): Removal | null => {
    const { doc } = view.state;
    const node = doc.nodeAt(pos);
    const dom = view.nodeDOM(pos) as Element | null;
    if (!node || !dom) return null;
    for (const other of bus.members) {
      const within = other !== member && dom.contains(other.view().dom) ? other.inside() : null;
      if (within) return { file: within.file, start: within.at, end: within.at, within: "component", up: within.up };
    }
    const own: Removal[] = [];
    node.descendants((child, offset) => {
      const source = own.length ? null : parseSrc(child.attrs.src ?? null);
      if (source) own.push({ file: source.file, start: source.start, end: source.start, within: "component", up: doc.resolve(pos + 1 + offset).depth - doc.resolve(pos).depth - 1 });
      return !own.length && child.type === N.container;
    });
    if (own[0]) return own[0];
    if (isInert(node)) return null;
    const $pos = doc.resolve(pos);
    const parent = $pos.parent;
    for (const side of ["after", "before"] as const) {
      let skip = 0;
      for (let index = $pos.index() + (side === "after" ? -1 : 1); index >= 0 && index < parent.childCount; index += side === "after" ? -1 : 1) {
        const sibling = parent.child(index);
        if (isInert(sibling)) return null;
        const source = parseSrc(sibling.attrs.src ?? null);
        if (source) return { ...source, side, skip };
        if (!isComponent(sibling)) break;
        if (rendered(sibling)) skip++;
      }
    }
    return null;
  };

  async function removeStructure(locate: () => Removal | null, beside?: Node, gone?: HTMLElement | null): Promise<boolean> {
    if (held !== null) return false;
    setHeld([]);
    try {
      const views = [...bus.members]
        .map((other) => other.view())
        .filter((other) => other.dom.contains(view.dom))
        .sort((a, b) => (a.dom.contains(b.dom) ? 1 : -1))
        .map((other) => ({ view: other, near: other === view && !beside ? view.state.selection.from : other.posAtDOM(beside ?? view.dom, 0) }));
      const mark = bus.mark?.(beside instanceof Element ? beside : view.dom);
      const focusNear = () => {
        const kept = views.find((entry) => !entry.view.isDestroyed && entry.view.dom.isConnected && !gone?.contains(entry.view.dom));
        if (!kept) return;
        const { doc } = kept.view.state;
        const $near = doc.resolve(Math.min(kept.near, doc.content.size));
        const selection = Selection.findFrom($near, -1, true) ?? Selection.findFrom($near, 1, true);
        if (!selection) return;
        kept.view.dispatch(kept.view.state.tr.setSelection(selection));
        kept.view.focus();
      };
      let restore = () => {};
      if (gone && "pmViewDesc" in gone) {
        gone.setAttribute("data-nbr-gone", "");
        restore = () => gone.removeAttribute("data-nbr-gone");
      } else if (gone) {
        const parent = gone.parentNode;
        const next = gone.nextSibling;
        gone.remove();
        restore = () => parent?.insertBefore(gone, next);
      }
      if (gone && !(mark && bus.focusAt?.(mark))) focusNear();
      await flush();
      const target = locate();
      const result = target ? await post("component", { op: "remove", ...target }) : null;
      if (result?.status !== "saved") {
        restore();
        toast(result?.status === "stale" ? "This page changed on disk. Showing the latest." : "That couldn't be removed here.");
        if (result) await bus.reloadAll();
        return false;
      }
      bus.record(result);
      await bus.reloadAll();
      if (result.sibling && (await refocus(mark))) return true;
      focusNear();
      return true;
    } finally {
      const items = held!;
      if (!items.length) setHeld(null);
      else
        setTimeout(() => {
          setHeld(null);
          replay(items);
        }, 30);
    }
  }

  const refOf = (pos: number) => {
    const node = view.state.doc.nodeAt(pos);
    if (!node) return null;
    if (!isComponent(node)) {
      const source = parseSrc(node.attrs.src ?? null);
      return source ? { file: source.file, ref: { start: source.start, end: source.end } } : null;
    }
    const found = locateComponent(pos);
    if (!found) return null;
    const { file, start, end } = found;
    return { file, ref: "within" in found ? { start, end, inner: true } : { start, end, side: found.side, skip: found.skip } };
  };

  let moves: Promise<unknown> = Promise.resolve();
  type Move = { from: number; beside: number; side: "before" | "after"; back?: (index: number) => Promise<void> };
  function moveStructure(plan: () => Move | null, landed: () => void, keep = false): Promise<boolean> {
    moving++;
    const run = moves
      .then(() => moveNow(plan, landed, keep))
      .finally(() => {
        moving--;
        if (!moving && held === null && parked.length) replay(parked.splice(0));
      });
    moves = run.catch(() => {});
    return run;
  }

  const firstSource = (node: PMNode, pos: number, file: number | null) => {
    let found: number | null = null;
    const look = (root: PMNode) =>
      root.descendants((child) => {
        const source = found === null && child.type.spec.attrs?.uid ? parseSrc(child.attrs.src ?? null) : null;
        if (source && (file === null || source.file === file)) found = source.start;
        return found === null;
      });
    const own = node.type.spec.attrs?.uid ? parseSrc(node.attrs.src ?? null) : null;
    if (own && (file === null || own.file === file)) return own.start;
    look(node);
    const dom = view.nodeDOM(pos);
    if (found === null && dom instanceof Element) for (const other of bus.members) if (found === null && other !== member && dom.contains(other.view().dom)) look(other.view().state.doc);
    return found;
  };

  const filesOf = (pos: number) => {
    const node = view.state.doc.nodeAt(pos);
    const dom = view.nodeDOM(pos);
    const files = new Set<number>();
    if (!node || !(dom instanceof Element) || dom.closest("[data-nbr-decoration]")) return files;
    const add = (child: PMNode) => {
      const source = child.type.spec.attrs?.uid ? parseSrc(child.attrs.src ?? null) : null;
      if (source) files.add(source.file);
    };
    add(node);
    node.descendants((child) => void add(child));
    for (const element of [dom, ...dom.querySelectorAll("[data-nbr], [data-nbr-code]")]) {
      const stamp = element.getAttribute("data-nbr") ?? element.getAttribute("data-nbr-code");
      if (stamp) files.add(Number(stamp.split(".")[0]));
    }
    return files;
  };

  const elsewhere = (pos: number, file: number) => {
    const files = filesOf(pos);
    return files.size > 0 && !files.has(file);
  };

  const crossing = (from: number, gap: number, file: number): { beside: number; side: "before" | "after" } | null => {
    const { doc } = view.state;
    if (gap === from || gap === from + 1) return null;
    const mine = (index: number) => {
      const ref = index !== from && doc.maybeChild(index) ? refOf(topPos(doc, index)) : null;
      return ref?.file === file && !("side" in ref.ref) && !("inner" in ref.ref);
    };
    const foreign = (index: number) => !!doc.maybeChild(index) && !mine(index) && elsewhere(topPos(doc, index), file);
    const passable = (low: number, high: number) => {
      for (let index = low; index < high; index++) if (index !== from && !mine(index) && !foreign(index)) return false;
      return true;
    };
    if (mine(gap - 1)) return passable(Math.min(from + 1, gap), Math.max(from, gap)) ? { beside: gap - 1, side: "after" } : null;
    if (mine(gap)) return passable(Math.min(from + 1, gap), Math.max(from, gap)) ? { beside: gap, side: "before" } : null;
    const up = gap <= from;
    let at = up ? from - 1 : from + 1;
    let previous: Set<number> | null = null;
    while (foreign(at)) {
      const files = filesOf(topPos(doc, at));
      if ((previous && ![...files].some((other) => previous!.has(other))) || [...files].some((other) => [...bus.members].some((member) => member.repeats(other)))) return null;
      previous = files;
      at += up ? -1 : 1;
    }
    if (!mine(at) || (up ? gap <= at : gap > at)) return null;
    return up ? { beside: at, side: "after" } : { beside: at, side: "before" };
  };

  const sourcedAcross = (from: number, landed: number, file: number) => {
    const { doc } = view.state;
    for (let at = Math.max(0, Math.min(from, landed) - 1); at <= Math.min(doc.childCount - 1, Math.max(from, landed) + 1); at++) {
      const pos = topPos(doc, at);
      if (firstSource(doc.child(at), pos, at === landed ? file : null) === null && (at === landed || !elsewhere(pos, file))) return false;
    }
    return true;
  };

  const inOrder = (file: number, to: (offset: number) => number) => {
    let last = -1;
    let ordered = true;
    view.state.doc.forEach((child, pos) => {
      const at = ordered ? firstSource(child, pos, file) : null;
      if (at === null) return;
      ordered = to(at) > last;
      last = to(at);
    });
    return ordered;
  };

  async function moveNow(plan: () => Move | null, landed: () => void, keep: boolean): Promise<boolean> {
    for (let wait = 0; held !== null && wait < 60; wait++) await new Promise((resolve) => setTimeout(resolve, 25));
    if (held !== null || view.isDestroyed) return false;
    setHeld(parked.splice(0));
    try {
      const edited = bus.edits;
      await Promise.all([...bus.members].map((member) => member.flush()));
      if (fileIds().some((file) => doubted.has(file))) {
        toast("This page changed on disk. Showing the latest.");
        await bus.reloadAll();
        return false;
      }
      const planned = plan();
      if (!planned || planned.from === planned.beside) return false;
      const { from: fromIndex, back } = planned;
      let { beside: besideIndex, side } = planned;
      const moved = refOf(topPos(view.state.doc, fromIndex));
      const own = moved && !("side" in moved.ref) && !("inner" in moved.ref) ? moved.file : undefined;
      if (own !== undefined && refOf(topPos(view.state.doc, besideIndex))?.file !== own && ![...bus.members].some((other) => other.repeats(own))) {
        const retarget = crossing(fromIndex, side === "after" ? besideIndex + 1 : besideIndex, own);
        if (retarget) ({ beside: besideIndex, side } = retarget);
      }
      const from = topPos(view.state.doc, fromIndex);
      const beside = topPos(view.state.doc, besideIndex);
      const { doc, selection } = view.state;
      const node = from < 0 ? null : doc.nodeAt(from);
      const other = beside < 0 ? null : doc.nodeAt(beside);
      const block = node && refOf(from);
      const target = other && refOf(beside);
      if (!node || !other || !block || !target || block.file !== target.file) {
        toast("That block can't be moved there.");
        return false;
      }
      const inside = keep && selection.from > from && selection.to < from + node.nodeSize ? { anchor: selection.anchor - from, head: selection.head - from } : null;
      const highlighted = (highlightKey.getState(view.state) as DecorationSet | undefined)?.find(from, from + node.nodeSize) ?? [];
      const tr = view.state.tr.delete(from, from + node.nodeSize);
      const to = tr.mapping.map(side === "before" ? beside : beside + other.nodeSize, side === "before" ? -1 : 1);
      tr.insert(to, node);
      tr.setMeta(
        highlightKey,
        highlighted.map((decoration) => Decoration.inline(decoration.from - from + to, decoration.to - from + to, { class: decoration.spec.className }, decoration.spec)),
      );
      tr.setSelection(
        inside
          ? TextSelection.between(tr.doc.resolve(to + inside.anchor), tr.doc.resolve(to + inside.head))
          : isComponent(node)
            ? NodeSelection.create(tr.doc, to)
            : new BlockSelection(tr.doc.resolve(to)),
      );
      const order: unknown[] = [];
      doc.forEach((child) => void order.push(child.attrs.uid));
      if (!back) view.focus();
      for (const member of bus.members) member.hold(true);
      view.dispatch(tr.setMeta("nbr-sync", true).setMeta("addToHistory", false));
      const landedAt = tr.doc.resolve(to).index(0);
      order.splice(landedAt, 0, ...order.splice(fromIndex, 1));
      const placedDoc = view.state.doc;
      const placedOrder: unknown[] = [];
      placedDoc.forEach((child) => void placedOrder.push(child.attrs.uid));
      const placed = view.nodeDOM(topPos(placedDoc, landedAt));
      const headings = placed instanceof Element ? [placed, ...placed.querySelectorAll(HEADINGS)].filter((element) => element.matches(HEADINGS)) : [];
      const onlyMoved =
        working === 0 &&
        bus.edits === edited &&
        placedDoc.eq(tr.doc) &&
        placedOrder.length === order.length &&
        placedOrder.every((uid, index) => uid === order[index]);
      const looksRendered =
        sourcedAcross(fromIndex, landedAt, block.file) &&
        !(headings.length && view.dom.querySelector(`[data-nbr-island] :is(${HEADINGS})`)) &&
        !headings.some((heading) => [...document.querySelectorAll(`.nbr-pm :is(${HEADINGS})`)].some((other) => !headings.includes(other) && !other.closest(".nbr-ghost") && slugText(other) === slugText(heading))) &&
        !(placed instanceof Element && placed.querySelector("[data-footnote-ref]")) &&
        ![...bus.members].some((member) => member.repeats(block.file));
      reveal(landedAt, keep);
      landed();
      const rev = bases.get(block.file);
      const result = await post("component", { op: "move", file: block.file, rev, block: block.ref, beside: target.ref, side });
      if (result.status === "saved") bus.record(result);
      else toast(result.status === "stale" ? "This page changed on disk. Showing the latest." : "That block can't be moved there.");
      const relocate = result.status === "saved" && Array.isArray(result.map) ? relocator(result.map as Relocation) : null;
      const ordered = relocate && inOrder(block.file, relocate);
      const saved = typeof result.rev === "string" ? result.rev : undefined;
      const synced = relocate && saved && onlyMoved && rev !== undefined && !doubted.has(block.file) && view.state.doc === placedDoc;
      if (synced) {
        bases.set(block.file, saved);
        for (const member of bus.members) member.relocate(block.file, relocate);
      }
      if (synced && ordered && looksRendered) {
        scheduleRemount();
        if (headings.length) options.onSaved?.();
      } else await bus.reloadAll();
      await back?.(landedAt);
      return result.status === "saved";
    } finally {
      for (const member of bus.members) member.hold(false);
      release();
    }
  }

  const ready = (async () => {
    const first = fileIds()[0];
    if (first === undefined) return;
    type Available = { name: string; label: string; glyph: string; keywords: string; placeholder: string | null };
    if (!bus.available.has(first)) {
      const asked = post("components", { file: first });
      bus.available.set(first, asked);
      asked.catch(() => bus.available.delete(first));
    }
    const available = ((await bus.available.get(first)!).components as Available[] | undefined) ?? [];
    const extra: BlockChoice[] = available.map((component) => ({
      kind: `component:${component.name}`,
      glyph: component.glyph,
      label: component.label,
      keywords: component.keywords,
      run: (_view, from, to) =>
        void insertStructure(from, to, (anchor) => ({ op: "insert", name: component.name, anchor: { start: anchor.start, end: anchor.end, side: anchor.side, skip: anchor.skip ?? 0 } }), component.placeholder),
    }));
    if (options.region) {
      let source: ReturnType<typeof parseSrc> = null;
      view.state.doc.forEach((child) => {
        source ??= parseSrc(child.attrs.src ?? null);
      });
      if (source) {
        const { file, start, end } = source as { file: number; start: number; end: number };
        const found = await post("itemOf", { file, start, end });
        const item = found.item as { item: string; label: string } | null;
        if (item) {
          inItem = true;
          newItem = (from, to, joins = false) =>
            void insertStructure(from, to, (anchor) => ({ op: "item", start: anchor.start, end: anchor.end, joins }), (found.placeholder as string | null) ?? null, (found.title as string | null) ?? null);
          extra.unshift(
            {
              kind: "item",
              glyph: "+",
              label: `New ${item.label.toLowerCase()}`,
              keywords: `new add ${item.label.toLowerCase()} item another`,
              run: (_view, from, to) => newItem?.(from, to),
            },
            {
              kind: "item-remove",
              glyph: "−",
              label: `Delete ${item.label.toLowerCase()}`,
              keywords: `delete remove ${item.label.toLowerCase()} item`,
              run: (target, from, to) => {
                target.dispatch(target.state.tr.delete(from, to));
                void removeStructure(() => around("item"), undefined, bus.itemElement?.(view.dom));
              },
            },
          );
        }
      }
    }
    const containerAt = (state: EditorState) => {
      const { $from } = state.selection;
      for (let depth = $from.depth - 1; depth > 0; depth--) if ($from.node(depth).type === N.container) return $from.before(depth);
      return -1;
    };
    extra.push({
      kind: "block-remove",
      glyph: "×",
      label: "Delete block",
      keywords: "delete remove block callout steps cards tabs",
      when: (target) => inItem || containerAt(target.state) >= 0,
      run: (target, from, to) => {
        target.dispatch(target.state.tr.delete(from, to));
        const at = containerAt(target.state);
        void removeStructure(() => (at >= 0 ? locateComponent(at) : around("component")), undefined, at >= 0 ? (target.nodeDOM(at) as HTMLElement | null) : null);
      },
    });
    menu.extend(extra);
  })();
  readyNow = ready;

  attached = fields.attach();

  const undoOutside = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    const key = event.key.toLowerCase();
    if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || (key !== "z" && !(key === "y" && !event.shiftKey))) return;
    if (target?.isContentEditable || target?.closest?.("input, textarea, select")) return;
    event.preventDefault();
    const last = [...bus.members].find((other) => other.view() === bus.last) ?? member;
    if (event.shiftKey || key === "y") last.redo();
    else last.undo();
  };
  if (!options.region) document.addEventListener("keydown", undoOutside);

  return {
    destroy() {
      document.removeEventListener("keydown", undoOutside);
      if (!options.region) {
        onPoint = null;
        onEdge = null;
        root.removeEventListener("keydown", edgeKey, true);
      }
      clearTimeout(timer);
      releases.delete(settleGaps);
      bus.members.delete(member);
      for (const [id, owner] of bus.texts) if (owner === view) bus.texts.delete(id);
      fields.close();
      toolbar.destroy();
      tableBar?.destroy();
      grip?.destroy();
      menu.destroy();
      if (!options.region) live?.remove();
      view.destroy();
    },
    flush: async () => {
      await Promise.all([...bus.members].map((other) => other.flush()));
    },
    reload,
    latest: async () => {
      const until = Date.now() + 8000;
      while ((held !== null || working > 0) && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 30));
      await Promise.all([...bus.members].map((other) => other.flush()));
      while (Date.now() < until) {
        const page = new DOMParser().parseFromString(await fetchPage(), "text/html");
        const stamps = stampsOf(page);
        if (!stamps.length) return null;
        const revs = ((await post("units", { files: stampFiles(page) })).revs as Record<string, string> | undefined) ?? {};
        if (stamps.every(([file, rev]) => revs[file!] === rev)) return page;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return null;
    },
    edits: () => bus.edits + activity,
    pending: () => held !== null || working > 0,
    busy: () => [...bus.members].some((other) => other.busy()),
    files: () => [...new Set(fileIds())],
    revision: (file) => (doubted.has(file) ? undefined : bases.get(file)),
    headings: () => {
      const texts: string[] = [];
      const shown = document.createElement("template");
      view.state.doc.descendants((node) => {
        if (node.type !== N.heading) return true;
        let text = "";
        node.descendants((child) => {
          if (child.isText) text += child.text;
          else if (child.type === N.inline_island && !child.attrs.decoration) {
            shown.innerHTML = child.attrs.html;
            text += shownText(shown.content);
          }
          return true;
        });
        texts.push(text.replace(/\s+/g, " ").trim());
        return false;
      });
      return texts;
    },
    headingTexts: (headings) => headings.map((heading) => editableText(heading).replace(/\s+/g, " ").trim()),
    syncHeadingIds(ids: (string | null)[]) {
      const tr = view.state.tr;
      let index = 0;
      view.state.doc.descendants((node, pos) => {
        if (node.type !== N.heading) return true;
        const id = ids[index++];
        if (id !== undefined && id !== node.attrs.id) tr.setNodeAttribute(pos, "id", id);
        return false;
      });
      if (tr.steps.length) view.dispatch(tr.setMeta("addToHistory", false).setMeta("nbr-sync", true));
    },
    root: () => view.dom as HTMLElement,
    attachProps: fields.attach,
  };
}

function stickyTop(): number {
  let bottom = 0;
  for (const element of document.elementsFromPoint(window.innerWidth / 2, 1)) {
    const position = getComputedStyle(element).position;
    if (position === "sticky" || position === "fixed") bottom = Math.max(bottom, element.getBoundingClientRect().bottom);
  }
  return bottom;
}

function linkAt($pos: ResolvedPos, sides: ("after" | "before")[]) {
  const parent = $pos.parent;
  for (const side of sides) {
    const found = side === "after" ? parent.childAfter($pos.parentOffset) : parent.childBefore($pos.parentOffset);
    const mark = found.node?.marks.find((candidate) => candidate.type === M.link);
    if (!mark) continue;
    let first = found.index;
    let last = found.index;
    while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--;
    while (last < parent.childCount - 1 && mark.isInSet(parent.child(last + 1).marks)) last++;
    let from = $pos.start();
    for (let index = 0; index < first; index++) from += parent.child(index).nodeSize;
    let to = from;
    for (let index = first; index <= last; index++) to += parent.child(index).nodeSize;
    return { from, to, attrs: mark.attrs as { href: string; title: string | null; extra: string | null } };
  }
  return null;
}

function createToolbar() {
  const element = document.createElement("div");
  element.className = "nbr-toolbar2";
  element.hidden = true;
  const buttons: [string, string, () => MarkType][] = [
    ["B", "Bold (⌘B)", () => M.strong!],
    ["I", "Italic (⌘I)", () => M.em!],
    ["S", "Strikethrough (⌘⇧X)", () => M.strike!],
    ["</>", "Code (⌘E)", () => M.code!],
  ];
  let current: EditorView | null = null;
  const markButtons = buttons.map(([label, title, type]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.title = title;
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      if (current) toggleAll(type())(current.state, current.dispatch);
    });
    element.append(button);
    return { button, type };
  });
  const linkButton = document.createElement("button");
  linkButton.type = "button";
  linkButton.textContent = "Link";
  linkButton.title = "Link (⌘K)";
  linkButton.addEventListener("mousedown", (event) => {
    event.preventDefault();
    if (current) link(current);
  });
  element.append(linkButton);
  const input = document.createElement("input");
  input.placeholder = "Paste a link, then Enter";
  input.hidden = true;
  element.append(input);
  document.body.append(element);

  let linkRange: { from: number; to: number } | null = null;
  let linkKept: { title?: string | null; extra?: string | null } = {};
  const SAFE = /^(https?:\/\/|mailto:|\/|#|\.{1,2}\/)/i;

  function link(view: EditorView) {
    current = view;
    const { $from, $to, empty } = view.state.selection;
    const start = linkAt($from, empty ? ["after", "before"] : ["after"]);
    const end = empty ? start : linkAt($to, ["before"]);
    if (empty && !start) return;
    const from = start?.from ?? $from.pos;
    const to = end?.to ?? $to.pos;
    linkRange = { from, to };
    linkKept = start && end && start.from === end.from ? start.attrs : {};
    let existing = "";
    view.state.doc.nodesBetween(from, to, (node) => {
      const mark = node.marks.find((candidate) => candidate.type === M.link);
      if (mark) existing = mark.attrs.href;
    });
    markButtons.forEach(({ button }) => (button.hidden = true));
    linkButton.hidden = true;
    input.hidden = false;
    input.value = existing;
    element.hidden = false;
    input.focus();
    input.select();
  }

  function closeLink() {
    if (input.hidden) return;
    input.hidden = true;
    linkButton.hidden = false;
    linkRange = null;
    if (current) show(current);
  }

  function show(view: EditorView) {
    current = view;
    if (!input.hidden) return;
    const selection = view.state.selection;
    const inLink = selection.empty ? linkAt(selection.$from, ["after", "before"]) : null;
    const { $from, $to } = selection;
    const starter = $from.sameParent($to) && $from.pos === $from.start() && $to.pos === $from.end() && PLACEHOLDERS.has($from.parent.textContent);
    if ((selection.empty && !inLink) || starter || !view.hasFocus() || selection instanceof NodeSelection || selection instanceof BlockSelection || $from.parent.type === N.code_block) {
      element.hidden = true;
      return;
    }
    const from = inLink?.from ?? selection.from;
    const to = inLink?.to ?? selection.to;
    markButtons.forEach(({ button }) => (button.hidden = !!inLink));
    linkButton.textContent = inLink ? inLink.attrs.href : "Link";
    linkButton.title = inLink ? "Edit link (⌘K)" : "Link (⌘K)";
    linkButton.classList.toggle("nbr-href", !!inLink);
    const start = view.coordsAtPos(from);
    const end = view.coordsAtPos(to);
    element.hidden = false;
    const width = element.offsetWidth;
    const left = Math.max(8, Math.min((start.left + end.right) / 2 - width / 2, window.innerWidth - width - 8));
    element.style.left = `${left + window.scrollX}px`;
    const above = Math.min(start.top, end.top) - element.offsetHeight - 8;
    const placed = above < stickyTop() ? Math.max(start.bottom, end.bottom) + 8 : above;
    element.style.top = `${placed + window.scrollY}px`;
    for (const { button, type } of markButtons) {
      let active = false;
      view.state.doc.nodesBetween(from, to, (node) => {
        if (node.isText && type().isInSet(node.marks)) active = true;
      });
      button.setAttribute("aria-pressed", String(active));
    }
  }

  input.addEventListener("keydown", (event) => {
    if (!current || !linkRange) return;
    if (event.key === "Escape") {
      event.preventDefault();
      current.focus();
      closeLink();
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const typed = input.value.trim();
    const href = /^[^\s@/:]+@[^\s@]+\.[^\s@]+$/.test(typed)
      ? `mailto:${typed}`
      : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(typed) && !/^(https?:|mailto:|\/|#|\.)/i.test(typed)
        ? `https://${typed}`
        : typed;
    const { from, to } = linkRange;
    const tr = current.state.tr.removeMark(from, to, M.link);
    if (href && SAFE.test(href)) tr.addMark(from, to, M.link!.create({ ...linkKept, href }));
    else if (href) {
      input.setCustomValidity("Use a web, relative or mailto link");
      input.reportValidity();
      return;
    }
    current.dispatch(tr);
    current.focus();
    closeLink();
  });
  input.addEventListener("blur", () => setTimeout(closeLink, 100));

  return {
    link,
    update: show,
    destroy() {
      element.remove();
    },
  };
}

const noCellSelection = new Plugin({
  appendTransaction(transactions, _old, state) {
    if (!transactions.some((tr) => tr.selectionSet) || !(state.selection instanceof CellSelection)) return null;
    const $head = state.selection.$headCell;
    return state.tr.setSelection(TextSelection.near(state.doc.resolve($head.pos + 1)));
  },
});

type Axis = "row" | "column";

function createTableAdders(view: EditorView) {
  const make = (axis: Axis) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nbr-table-add";
    button.dataset.axis = axis;
    button.setAttribute("aria-label", axis === "row" ? "Add row" : "Add column");
    button.textContent = "+";
    button.hidden = true;
    document.body.append(button);
    return button;
  };
  const row = make("row");
  const column = make("column");
  const handle = (axis: Axis) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nbr-table-handle";
    button.dataset.axis = axis;
    button.setAttribute("aria-label", axis === "row" ? "Row options" : "Column options");
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = GRIP.replace('width="10" height="16"', 'width="6" height="10"');
    button.hidden = true;
    document.body.append(button);
    return button;
  };
  const handles = { row: handle("row"), column: handle("column") };
  const pick = document.createElement("div");
  pick.className = "nbr-table-pick";
  pick.hidden = true;
  const menu = document.createElement("div");
  menu.className = "nbr-menu2 nbr-table-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  document.body.append(pick, menu);
  let hovered: HTMLElement | null = null;
  let current: HTMLElement | null = null;
  let cell: HTMLTableCellElement | null = null;
  let open: { axis: Axis; grid: HTMLTableElement; index: number } | null = null;
  let hideTimer = 0;

  const anchor = () => (open ? ((open.axis === "row" ? open.grid.rows[open.index]?.cells[0] : open.grid.rows[0]?.cells[open.index]) ?? null) : cell);
  const placeHandles = () => {
    const target = anchor();
    const wrapper = target?.closest<HTMLElement>("[data-nbr-table]");
    if (!target?.isConnected || !wrapper) {
      handles.row.hidden = handles.column.hidden = true;
      return;
    }
    const box = target.getBoundingClientRect();
    const rect = wrapper.getBoundingClientRect();
    const left = Math.max(box.left, rect.left);
    const right = Math.min(box.right, rect.right);
    handles.column.hidden = open?.axis === "row" || right <= left;
    handles.row.hidden = open?.axis === "column";
    Object.assign(handles.column.style, { left: `${(left + right) / 2 - 12 + window.scrollX}px`, top: `${rect.top - 6 + window.scrollY}px` });
    Object.assign(handles.row.style, { left: `${rect.left - 6 + window.scrollX}px`, top: `${box.top + box.height / 2 - 12 + window.scrollY}px` });
  };
  const caretGrid = () => {
    const { $from } = view.state.selection;
    for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === N.table) return { node: $from.node(depth), start: $from.start(depth) };
    return null;
  };
  const close = () => {
    if (!open) return;
    handles[open.axis].setAttribute("aria-expanded", "false");
    announce("");
    open = null;
    pick.hidden = menu.hidden = true;
    menu.replaceChildren();
    document.removeEventListener("keydown", onMenuKey, true);
    document.removeEventListener("mousedown", onOutside, true);
    placeHandles();
  };
  const act = (command: Command, land: (index: number, map: TableMap) => [number, number]) => {
    if (!open) return;
    const { axis, grid, index } = open;
    close();
    const from = grid.rows[axis === "row" ? index : 0]?.cells[axis === "row" ? 0 : index];
    if (!from?.isConnected) return;
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(view.posAtDOM(from, 0)))));
    if (!command(view.state, view.dispatch)) return;
    const table = caretGrid();
    if (!table) return;
    const map = TableMap.get(table.node);
    const [rowIndex, columnIndex] = land(index, map);
    focusCell(table, Math.min(rowIndex, map.height - 1), Math.min(columnIndex, map.width - 1));
    cell = null;
    placeHandles();
  };
  const show = (axis: Axis) => {
    revive();
    const grid = cell?.closest("table");
    if (!cell || !grid) return;
    close();
    const index = axis === "row" ? (cell.parentElement as HTMLTableRowElement).rowIndex : cell.cellIndex;
    open = { axis, grid, index };
    const cells = axis === "row" ? [...grid.rows[index]!.cells] : [...grid.rows].map((line) => line.cells[index]!);
    const first = cells[0]!.getBoundingClientRect();
    const last = cells.at(-1)!.getBoundingClientRect();
    const frame = (grid.closest("[data-nbr-table]") ?? grid).getBoundingClientRect();
    const start = Math.max(first.left, frame.left);
    Object.assign(pick.style, { left: `${start + window.scrollX}px`, top: `${first.top + window.scrollY}px`, width: `${Math.min(last.right, frame.right) - start}px`, height: `${last.bottom - first.top}px` });
    const choices: [string, () => void][] =
      axis === "column"
        ? [
            ["Insert left", () => act(addColumnBefore, (at) => [0, at])],
            ["Insert right", () => act(addColumnAfter, (at) => [0, at + 1])],
            ...(grid.rows[0]!.cells.length > 1 ? ([["Delete", () => act(deleteColumn, (at) => [0, at])]] as [string, () => void][]) : []),
          ]
        : [
            ...(index > 0 ? ([["Insert above", () => act(addRowBefore, (at) => [at, 0])]] as [string, () => void][]) : []),
            ["Insert below", () => act(addRowAfter, (at) => [at + 1, 0])],
            ...(index > 0 ? ([["Delete", () => act(deleteRow, (at) => [at, 0])]] as [string, () => void][]) : []),
          ];
    for (const [label, run] of choices) {
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.textContent = label;
      item.addEventListener("mousedown", (event) => {
        event.preventDefault();
        run();
      });
      menu.append(item);
    }
    placeHandles();
    pick.hidden = menu.hidden = false;
    const at = handles[axis].getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const page = document.documentElement;
    const left = Math.max(8, Math.min(axis === "column" ? at.left : at.right + 4, page.clientWidth - size.width - 8));
    const below = axis === "column" ? at.bottom + 4 : at.top;
    const top = below + size.height > page.clientHeight - 8 ? Math.max(8, (axis === "column" ? at.top - 4 : at.bottom) - size.height) : below;
    Object.assign(menu.style, { left: `${left + window.scrollX}px`, top: `${top + window.scrollY}px` });
    handles[axis].setAttribute("aria-expanded", "true");
    menu.setAttribute("aria-label", handles[axis].getAttribute("aria-label")!);
    document.addEventListener("keydown", onMenuKey, true);
    document.addEventListener("mousedown", onOutside, true);
  };
  const onOutside = (event: MouseEvent) => {
    const target = event.target as Node | null;
    if (!menu.contains(target) && !handles.row.contains(target) && !handles.column.contains(target)) close();
  };
  const onMenuKey = (event: KeyboardEvent) => {
    const items = [...menu.querySelectorAll<HTMLElement>("button")];
    const active = items.findIndex((item) => item.getAttribute("aria-selected") === "true");
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step && event.key !== "Escape" && !(event.key === "Enter" && active >= 0)) return close();
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") return close();
    if (event.key === "Enter") return items[active]!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    const next = (active + step + items.length + (active < 0 && step < 0 ? 1 : 0)) % items.length;
    items.forEach((item, at) => item.setAttribute("aria-selected", String(at === next)));
    announce(items[next]!.textContent);
  };
  for (const axis of ["row", "column"] as const) {
    handles[axis].addEventListener("mousedown", (event) => {
      event.preventDefault();
      if (open?.axis === axis) close();
      else show(axis);
    });
    handles[axis].addEventListener("mouseenter", () => clearTimeout(hideTimer));
    handles[axis].addEventListener("mouseleave", () => leave());
  }

  const tableAt = (wrapper: HTMLElement) => {
    const pos = view.posAtDOM(wrapper, 0);
    const $pos = view.state.doc.resolve(pos);
    for (let depth = $pos.depth; depth >= 0; depth--) if ($pos.node(depth).type === N.table) return { node: $pos.node(depth), start: $pos.start(depth) };
    const after = view.state.doc.nodeAt(pos);
    return after?.type === N.table ? { node: after, start: pos + 1 } : null;
  };
  const caretTable = () => {
    const { $from } = view.state.selection;
    for (let depth = $from.depth; depth > 0; depth--)
      if ($from.node(depth).type === N.table) return view.nodeDOM($from.before(depth)) as HTMLElement | null;
    return null;
  };
  let noted: { table: number; row: number; column: number } | null = null;
  const revive = () => {
    const table = noted ? tables()[noted.table] : undefined;
    if (hovered && !hovered.isConnected) hovered = table ?? null;
    if (current && !current.isConnected) current = table ?? null;
    if (cell && !cell.isConnected) cell = (noted && table?.querySelector("table")?.rows[noted.row]?.cells[noted.column]) ?? null;
    const live = hovered ?? current;
    if (live) noted = { table: tables().indexOf(live), row: cell ? (cell.parentElement as HTMLTableRowElement).rowIndex : -1, column: cell?.cellIndex ?? -1 };
  };
  const place = () => {
    revive();
    placeHandles();
    const wrapper = hovered ?? (view.hasFocus() ? caretTable() : null);
    if (!wrapper?.isConnected) {
      row.hidden = column.hidden = true;
      return;
    }
    const rect = wrapper.getBoundingClientRect();
    const gap = 6;
    const size = 20;
    row.hidden = column.hidden = false;
    Object.assign(row.style, { left: `${rect.left + window.scrollX}px`, top: `${rect.bottom + window.scrollY + gap}px`, width: `${rect.width}px`, height: `${size}px` });
    const room = document.documentElement.clientWidth - rect.right > size + gap;
    Object.assign(
      column.style,
      room
        ? { left: `${rect.right + gap + window.scrollX}px`, top: `${rect.top + window.scrollY}px`, width: `${size}px`, height: `${rect.height}px` }
        : { left: `${rect.right - size + window.scrollX}px`, top: `${rect.top - size - gap + window.scrollY}px`, width: `${size}px`, height: `${size}px` },
    );
    current = wrapper;
  };

  const focusCell = (table: { start: number }, rowIndex: number, columnIndex: number) => {
    const node = view.state.doc.resolve(table.start).parent;
    const map = TableMap.get(node);
    const target = table.start + map.map[rowIndex * map.width + columnIndex]! + 1;
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(target))).scrollIntoView());
    const landed = view.domAtPos(target).node;
    const box = (landed instanceof Element ? landed : landed.parentElement)?.closest("td, th");
    const wrapper = box?.closest<HTMLElement>("[data-nbr-table]");
    if (!box || !wrapper) return;
    const inner = box.getBoundingClientRect();
    const outer = wrapper.getBoundingClientRect();
    if (inner.right > outer.right) wrapper.scrollLeft += inner.right - outer.right;
    else if (inner.left < outer.left) wrapper.scrollLeft -= outer.left - inner.left;
  };
  const add = (axis: "row" | "column") => {
    revive();
    if (!current) return;
    const table = tableAt(current);
    if (!table) return;
    const map = TableMap.get(table.node);
    const anchorCell = axis === "row" ? map.map[(map.height - 1) * map.width]! : map.map[map.width - 1]!;
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(table.start + anchorCell + 1))));
    const command = axis === "row" ? addRowAfter : addColumnAfter;
    if (!command(view.state, view.dispatch)) return;
    const fresh = tableAt(current) ?? table;
    const after = TableMap.get(fresh.node);
    if (axis === "row") focusCell(fresh, after.height - 1, 0);
    else focusCell(fresh, 0, after.width - 1);
  };
  const tables = () => [...view.dom.querySelectorAll<HTMLElement>("[data-nbr-table]")].filter((each) => each.closest(".ProseMirror") === view.dom);
  for (const axis of ["row", "column"] as const) {
    deferred.set(axis === "row" ? row : column, () => {
      const index = current ? tables().indexOf(current) : -1;
      return index < 0
        ? null
        : () => {
            const wrapper = tables()[index];
            if (!wrapper) return;
            hovered = current = wrapper;
            add(axis);
          };
    });
    deferred.set(handles[axis], () => {
      const wrapper = cell?.closest<HTMLElement>("[data-nbr-table]");
      const index = wrapper ? tables().indexOf(wrapper) : -1;
      if (!cell || index < 0) return null;
      const at = [(cell.parentElement as HTMLTableRowElement).rowIndex, cell.cellIndex] as const;
      return () => {
        const next = tables()[index]?.querySelector("table")?.rows[at[0]]?.cells[at[1]];
        if (!next) return;
        hovered = tables()[index]!;
        cell = next;
        show(axis);
      };
    });
  }
  for (const [button, axis] of [[row, "row"], [column, "column"]] as const) {
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      add(axis);
    });
    button.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    button.addEventListener("mouseleave", () => leave());
  }
  const leave = () => {
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      hovered = cell = null;
      place();
    }, 250);
  };
  const onMove = (event: MouseEvent) => {
    const wrapper = (event.target as Element | null)?.closest?.("[data-nbr-table]") as HTMLElement | null;
    if (wrapper && wrapper.closest(".ProseMirror") === view.dom) {
      clearTimeout(hideTimer);
      const over = (event.target as Element).closest<HTMLTableCellElement>("td, th");
      if (hovered !== wrapper || (over && over !== cell)) {
        hovered = wrapper;
        cell = over ?? cell;
        place();
      }
    } else if (hovered) leave();
  };
  view.dom.addEventListener("mousemove", onMove);
  const onLeave = () => hovered && leave();
  view.dom.addEventListener("mouseleave", onLeave);
  const onType = () => {
    if (!cell || open) return;
    cell = null;
    placeHandles();
  };
  view.dom.addEventListener("keydown", onType);
  const onScroll = () => {
    close();
    place();
  };
  window.addEventListener("resize", onScroll);
  view.dom.addEventListener("scroll", onScroll, true);
  return {
    update() {
      place();
    },
    destroy() {
      clearTimeout(hideTimer);
      close();
      view.dom.removeEventListener("mousemove", onMove);
      view.dom.removeEventListener("mouseleave", onLeave);
      view.dom.removeEventListener("keydown", onType);
      view.dom.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      for (const element of [row, column, handles.row, handles.column, pick, menu]) element.remove();
    },
  };
}

const GRIP = `<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.3"/><circle cx="7.5" cy="3" r="1.3"/><circle cx="2.5" cy="8" r="1.3"/><circle cx="7.5" cy="8" r="1.3"/><circle cx="2.5" cy="13" r="1.3"/><circle cx="7.5" cy="13" r="1.3"/></g></svg>`;
const BIN = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.6 8.5h6.8l.6-8.5M6.7 7v4M9.3 7v4"/></svg>`;

function clearTop() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;height:calc(var(--nb-header-height, 0px) + 16px)";
  document.body.append(probe);
  const top = probe.offsetHeight;
  probe.remove();
  return top;
}

function createGrip(view: EditorView, remove: () => void, move: (from: number, beside: number, side: "before" | "after", landed: () => void) => Promise<boolean>) {
  const control = (name: string, label: string, icon: string) => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = name;
    element.hidden = true;
    element.innerHTML = icon;
    element.setAttribute("aria-label", label);
    element.addEventListener("mousedown", (event) => event.preventDefault());
    document.body.append(element);
    return element;
  };
  const button = control("nbr-grip", "Select or move block", GRIP);
  const bin = control("nbr-grip nbr-bin", "Delete block", BIN);
  let hovered: HTMLElement | null = null;
  let shown: HTMLElement | null = null;

  const picked = () => {
    const { selection } = view.state;
    if (!view.hasFocus() || !(selection instanceof NodeSelection || selection instanceof BlockSelection) || selection.$from.depth !== 0) return null;
    let element = view.nodeDOM(selection.from) as HTMLElement | null;
    while (element && element.parentElement !== view.dom) element = element.parentElement;
    return element?.hasAttribute("data-nbr-inert") ? null : element;
  };
  const spot = (block: HTMLElement) => {
    const rect = block.getBoundingClientRect();
    const line = Math.min(parseFloat(getComputedStyle(block).lineHeight) || 24, rect.height || 24);
    const left = Math.max(0, rect.left - 26);
    return { left: left + window.scrollX, width: Math.min(20, rect.left - left - 4), top: rect.top + window.scrollY + (line - 24) / 2 };
  };
  const place = () => {
    if (drag?.ghost) return;
    const busy = held !== null && !moving;
    const chosen = busy ? null : picked();
    const found = busy ? null : ((hovered?.isConnected ? hovered : null) ?? chosen);
    const block = found?.hasAttribute("data-nbr-inert") ? null : found;
    button.hidden = !block;
    bin.hidden = !chosen;
    shown = block;
    if (block) {
      const at = spot(block);
      Object.assign(button.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px` });
    }
    if (chosen) {
      const at = spot(chosen);
      const beside = at.left >= 26;
      const below = !clash(sibling(chosen, true), at.top + 24) || clash(sibling(chosen, false), at.top - 24);
      const top = beside ? at.top : below ? at.top + 24 : at.top - 24;
      Object.assign(bin.style, { left: `${beside ? at.left - 22 : at.left}px`, top: `${top}px`, width: `${at.width}px` });
      if (!beside && block && block !== chosen && clash(block, top)) button.style.top = `${top + 24}px`;
    }
  };
  const sibling = (block: HTMLElement, down: boolean) => {
    let other = down ? block.nextElementSibling : block.previousElementSibling;
    while (other && !(other instanceof HTMLElement && other.getClientRects().length)) other = down ? other.nextElementSibling : other.previousElementSibling;
    return other as HTMLElement | null;
  };
  const clash = (block: HTMLElement | null, top: number) => !!block && Math.abs(spot(block).top - top) < 24;

  const indexOf = (element: Element) => {
    let found = -1;
    view.state.doc.forEach((_node, offset, index) => {
      if (found < 0 && element.contains(view.nodeDOM(offset))) found = index;
    });
    return found;
  };
  const blockAt = (index: number) => {
    const at = topPos(view.state.doc, index);
    let element = at < 0 ? null : (view.nodeDOM(at) as HTMLElement | null);
    while (element && element.parentElement !== view.dom) element = element.parentElement;
    return element;
  };
  const click = (index: number) => {
    const { doc } = view.state;
    const at = topPos(doc, index);
    if (at < 0) return;
    view.focus();
    const type = doc.child(index).type;
    view.dispatch(view.state.tr.setSelection(type === N.island || type === N.container ? NodeSelection.create(doc, at) : new BlockSelection(doc.resolve(at))));
  };
  bin.addEventListener("click", () => {
    hovered = null;
    remove();
    place();
  });

  const line = document.createElement("div");
  line.className = "nbr-drop";
  line.hidden = true;
  document.body.append(line);
  type Drag = { index: number; x: number; y: number; px: number; py: number; ghost: HTMLElement | null; width: number; clear: number; drop: { beside: HTMLElement; side: "before" | "after" } | null; frame: number };
  let drag: Drag | null = null;
  let landing = 0;

  const sync = () => {
    if (!drag?.ghost) return;
    const at = liftedKey.getState(view.state) ?? null;
    if (at !== null) drag.index = view.state.doc.resolve(Math.min(at, view.state.doc.content.size)).index(0);
    else if (topPos(view.state.doc, drag.index) >= 0) view.dispatch(view.state.tr.setMeta(liftedKey, topPos(view.state.doc, drag.index)));
  };
  const follow = () => {
    if (!drag?.ghost) return;
    const x = Math.max(4, Math.min(drag.px + 14, window.innerWidth - drag.width - 8));
    const height = drag.ghost.offsetHeight;
    const y = drag.py + 12 + height > window.innerHeight - 4 ? Math.max(4, drag.py - 12 - height) : Math.max(4, drag.py + 12);
    drag.ghost.style.transform = `translate(${x}px, ${y}px)`;
  };
  const aim = () => {
    if (!drag?.ghost) return;
    sync();
    const source = blockAt(drag.index);
    const root = view.dom.getBoundingClientRect();
    const within = drag.px >= Math.max(0, root.left - 96) && drag.px <= Math.min(window.innerWidth, root.right + 48) && drag.py >= 0 && drag.py <= window.innerHeight;
    const items = [...view.dom.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.getClientRects().length > 0 && !child.matches("[data-footnotes]"));
    const rects = items.map((item) => item.getBoundingClientRect());
    let index = rects.findIndex((rect) => drag!.py < (rect.top + rect.bottom) / 2);
    if (index < 0) index = items.length;
    const open = (item: HTMLElement | undefined) => (item?.hasAttribute("data-nbr-inert") ? undefined : item);
    const before = items[index - 1];
    const after = items[index];
    const beside = open(before) ? { beside: before!, side: "after" as const } : open(after) ? { beside: after!, side: "before" as const } : null;
    if (!within || !beside || !source || before === source || after === source) {
      drag.drop = null;
      line.hidden = true;
      return;
    }
    drag.drop = beside;
    const y = before && after ? (rects[index - 1]!.bottom + rects[index]!.top) / 2 : before ? rects[index - 1]!.bottom + 8 : rects[index]!.top - 8;
    line.hidden = false;
    Object.assign(line.style, { left: `${root.left + window.scrollX}px`, top: `${y + window.scrollY}px`, width: `${root.width}px` });
  };
  const tick = () => {
    if (!drag) return;
    const edge = 72;
    const speed = drag.py < edge ? -Math.ceil((edge - drag.py) / 3) : drag.py > window.innerHeight - edge ? Math.ceil((drag.py - (window.innerHeight - edge)) / 3) : 0;
    if (speed) window.scrollBy({ top: speed, behavior: "instant" });
    aim();
    if (!speed && drag.drop && !line.hidden) {
      const y = line.getBoundingClientRect().top;
      const off = y < drag.clear ? y - drag.clear : y > window.innerHeight - 16 ? y - (window.innerHeight - 16) : 0;
      if (off) {
        window.scrollBy({ top: Math.sign(off) * Math.min(Math.abs(off), Math.ceil(Math.abs(off) / 6) + 4), behavior: "instant" });
        aim();
      }
    }
    drag.frame = requestAnimationFrame(tick);
  };
  const begin = (current: Drag) => {
    const block = blockAt(current.index);
    if (!block) return false;
    dragging = true;
    document.documentElement.setAttribute("data-nbr-dragging", "");
    view.dispatch(view.state.tr.setMeta(liftedKey, topPos(view.state.doc, current.index)));
    const ghost = document.createElement("div");
    ghost.className = [...view.dom.classList].filter((name) => !name.startsWith("ProseMirror")).join(" ") + " nbr-ghost";
    const copy = block.cloneNode(true) as HTMLElement;
    for (const name of ["data-nbr-picked", "data-nbr-lifted"]) copy.removeAttribute(name);
    copy.classList.remove("ProseMirror-selectednode");
    if (!copy.classList.length) copy.removeAttribute("class");
    ghost.append(copy);
    current.width = block.getBoundingClientRect().width + 26;
    ghost.style.width = `${current.width}px`;
    document.body.append(ghost);
    const inset = parseFloat(getComputedStyle(ghost).paddingTop);
    copy.style.setProperty("margin-top", `${inset - copy.offsetTop}px`, "important");
    ghost.style.height = `${copy.offsetHeight + ghost.offsetHeight - ghost.clientHeight + inset * 2}px`;
    current.ghost = ghost;
    current.frame = requestAnimationFrame(tick);
    return true;
  };
  const finish = (commit: boolean) => {
    if (drag?.ghost && commit) aim();
    const current = drag;
    drag = null;
    if (!current) return;
    if (!current.ghost) {
      if (commit) click(current.index);
      return;
    }
    cancelAnimationFrame(current.frame);
    dragging = false;
    document.documentElement.removeAttribute("data-nbr-dragging");
    hovered = null;
    const beside = commit && current.drop ? indexOf(current.drop.beside) : -1;
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      landing--;
      current.ghost!.remove();
      if (!drag?.ghost) {
        line.hidden = true;
        if (!view.isDestroyed && liftedKey.getState(view.state) !== null) view.dispatch(view.state.tr.setMeta(liftedKey, null));
      }
      place();
    };
    landing++;
    if (beside < 0) settle();
    else void move(current.index, beside, current.drop!.side, settle).finally(settle);
  };
  button.addEventListener("pointerdown", (event) => {
    const index = event.button === 0 && shown ? indexOf(shown) : -1;
    if (index < 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    drag = { index, x: event.clientX, y: event.clientY, px: event.clientX, py: event.clientY, ghost: null, width: 0, clear: clearTop(), drop: null, frame: 0 };
  });
  button.addEventListener("pointermove", (event) => {
    if (!drag) return;
    drag.px = event.clientX;
    drag.py = event.clientY;
    if (!drag.ghost) {
      if (Math.hypot(drag.px - drag.x, drag.py - drag.y) < 5 || landing > 0 || (held !== null && !moving)) return;
      if (!begin(drag)) {
        drag = null;
        return;
      }
    }
    follow();
    aim();
  });
  button.addEventListener("pointerup", () => finish(true));
  button.addEventListener("pointercancel", () => finish(false));
  button.addEventListener("lostpointercapture", () => finish(false));
  const onBlur = () => finish(false);
  const onResize = () => {
    if (drag?.ghost) finish(false);
    place();
  };

  const onMove = (event: MouseEvent) => {
    if (drag || button.contains(event.target as Node) || bin.contains(event.target as Node)) return;
    const root = view.dom.getBoundingClientRect();
    const inside = event.clientX >= root.left - 56 && event.clientX <= root.right && event.clientY >= root.top && event.clientY <= root.bottom;
    let element = !inside ? null : event.clientX >= root.left ? (event.target as Element | null) : document.elementFromPoint(root.left + 1, event.clientY);
    while (element && element.parentElement !== view.dom) element = element.parentElement;
    const next = !inside || element?.matches("[data-footnotes]") ? null : ((element as HTMLElement | null) ?? hovered);
    if (next === hovered) return;
    hovered = next;
    place();
  };
  const onKey = (event: KeyboardEvent) => {
    if (drag?.ghost) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") finish(false);
      return;
    }
    if (!hovered) return;
    hovered = null;
    place();
  };
  document.addEventListener("mousemove", onMove);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  window.addEventListener("blur", onBlur);
  return {
    update: place,
    destroy() {
      finish(false);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onBlur);
      button.remove();
      bin.remove();
      line.remove();
    },
  };
}

type Spot = { x: number; y: number };
type Click = { from: Spot; to: Spot; count: number; shift: boolean };
type Held = { key: KeyboardEventInit & { key: string } } | { paste: string; html: string; after?: boolean } | { click: Click } | { run: () => void };
const deferred = new WeakMap<Element, () => (() => void) | null>();
let pressed: Spot | null = null;
let pressing = false;
const releases = new Set<() => void>();
let live: HTMLElement | null = null;

function announce(text: string) {
  if (!live?.isConnected) {
    live = document.createElement("div");
    live.className = "nbr-live";
    live.setAttribute("role", "status");
    document.body.append(live);
  }
  if (live.textContent !== text) live.textContent = text;
}
let onPoint: ((click: Click) => void) | null = null;
let onEdge: ((key: KeyboardEventInit & { key: string }) => boolean) | null = null;
let copied: { paste: string; html: string } | null = null;
const clipKey = (key: KeyboardEventInit & { key: string }) => Boolean((key.metaKey || key.ctrlKey) && !key.altKey && !key.shiftKey && ["c", "x"].includes(key.key.toLowerCase()));

function lineAround($pos: ResolvedPos): [number, number] {
  if ($pos.parent.type !== N.code_block) return [$pos.start(), $pos.end()];
  const text = $pos.parent.textContent;
  const end = text.indexOf("\n", $pos.parentOffset);
  return [$pos.start() + text.lastIndexOf("\n", $pos.parentOffset - 1) + 1, $pos.start() + (end < 0 ? text.length : end)];
}
let held: Held[] | null = null;
let onHeld: ((item: Held) => void) | null = null;
const plainKey = (item: Held) => ("key" in item && item.key.key.length === 1 && !item.key.metaKey && !item.key.ctrlKey && !item.key.altKey ? item.key.key : null);
let holding = false;

const MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);

function motion(key: KeyboardEventInit & { key: string }) {
  const word = MAC ? key.altKey : key.ctrlKey;
  const edge = MAC && key.metaKey;
  const erase = key.key === "Backspace" || key.key === "Delete";
  const direction: "backward" | "forward" = ["Backspace", "ArrowLeft", "ArrowUp", "Home"].includes(key.key) ? "backward" : "forward";
  if (erase || key.key === "ArrowLeft" || key.key === "ArrowRight") return { erase, direction, granularity: edge ? "lineboundary" : word ? "word" : "character" };
  if (key.key === "ArrowUp" || key.key === "ArrowDown") return { erase, direction, granularity: edge ? "documentboundary" : "line" };
  if (!MAC && (key.key === "Home" || key.key === "End")) return { erase, direction, granularity: key.ctrlKey ? "documentboundary" : "lineboundary" };
  return null;
}

function travel(target: EditorView, key: KeyboardEventInit & { key: string }, views: EditorView[]) {
  const step = motion(key);
  const chosen = window.getSelection();
  const { selection } = target.state;
  if (!step || !chosen || !(selection instanceof TextSelection)) return false;
  if (step.erase && !selection.empty) {
    target.dispatch(target.state.tr.deleteSelection().scrollIntoView());
    return true;
  }
  chosen.modify(step.erase || key.shiftKey ? "extend" : "move", step.direction, step.granularity);
  const { anchorNode, anchorOffset, focusNode, focusOffset } = chosen;
  const within = (node: Node | null) => {
    const around = views.filter((candidate) => candidate.dom.contains(node));
    return around.find((candidate) => !around.some((other) => other !== candidate && candidate.dom.contains(other.dom)));
  };
  const title = (anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement)?.closest<HTMLElement>("[data-nbr-prop]");
  const landed = within(anchorNode);
  if (title?.isContentEditable && !step.erase) {
    title.focus();
    return true;
  }
  if (!anchorNode || !focusNode || !landed || landed !== within(focusNode) || (step.erase && landed !== target)) {
    target.focus();
    return true;
  }
  const { doc } = landed.state;
  const next = TextSelection.between(doc.resolve(landed.posAtDOM(anchorNode, anchorOffset)), doc.resolve(landed.posAtDOM(focusNode, focusOffset)));
  if (landed !== target) landed.focus();
  landed.dispatch((step.erase ? landed.state.tr.setSelection(next).deleteSelection() : landed.state.tr.setSelection(next)).scrollIntoView());
  return true;
}

function installHold() {
  if (holding) return;
  holding = true;
  const release = () => {
    if (!pressing) return;
    pressing = false;
    setTimeout(() => releases.forEach((settle) => settle()));
  };
  document.addEventListener("mousedown", (event) => void (pressing ||= event.isTrusted), true);
  document.addEventListener("mouseup", release, true);
  window.addEventListener("blur", release);
  document.addEventListener(
    "keydown",
    (event) => {
      if (held === null || ["Shift", "Meta", "Control", "Alt", "CapsLock"].includes(event.key)) return;
      const clip = clipKey(event);
      const direct = clip && event.key.toLowerCase() === "c" && held.every((item) => "click" in item);
      if (direct || ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "v")) return event.stopPropagation();
      if (!event.repeat) {
        held.push({ key: { key: event.key, code: event.code, metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey } });
        onHeld?.(held.at(-1)!);
      }
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  document.addEventListener(
    "paste",
    (event) => {
      if (held === null) return;
      const after = held.some((item) => "key" in item && clipKey(item.key));
      held.push({ paste: event.clipboardData?.getData("text/plain") ?? "", html: event.clipboardData?.getData("text/html") ?? "", after });
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  for (const type of ["copy", "cut"] as const)
    document.addEventListener(type, (event) => {
      copied = { paste: event.clipboardData?.getData("text/plain") || (window.getSelection()?.toString() ?? ""), html: event.clipboardData?.getData("text/html") ?? "" };
    });
  for (const type of ["mousedown", "mouseup", "click"])
    document.addEventListener(
      type,
      (event) => {
        if (!event.isTrusted || !(event instanceof MouseEvent)) return;
        const at = { x: event.clientX, y: event.clientY };
        if (type === "mousedown") pressed = held !== null && !event.button ? at : null;
        if (held === null || (type === "mouseup" && !pressed)) return void (type === "mouseup" && (pressed = null));
        if (type === "mouseup" && pressed) {
          const click = { from: pressed, to: at, count: event.detail, shift: event.shiftKey };
          const control = document.elementFromPoint(pressed.x, pressed.y)?.closest("button");
          const run = control ? deferred.get(control)?.() : null;
          pressed = null;
          if (run) held.push({ run });
          else {
            if (held.every((item) => "click" in item)) onPoint?.(click);
            held.push({ click });
          }
        }
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
}

function setHeld(next: Held[] | null) {
  if (next) activity++;
  held = next;
  if (!next) onHeld = null;
  document.documentElement.toggleAttribute("data-nbr-inserting", next !== null);
}

const fetchPage = () =>
  fetch(location.href, { cache: "no-store", signal: AbortSignal.timeout(8000) })
    .then((response) => response.text())
    .catch(() => "");

const INVISIBLE = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE"]);


type BlockChoice = { kind: string; glyph: string; label: string; keywords: string; when?: (view: EditorView) => boolean; run: (view: EditorView, from: number, to: number) => void };

const SYNTAX: Record<string, string> = { h1: "#", h2: "##", h3: "###", bullet: "-", numbered: "1.", quote: ">", code: "```", divider: "---", table: "| |" };

function createMenu(onBlocked: (message: string) => void) {
  const element = document.createElement("div");
  element.className = "nbr-menu2";
  element.setAttribute("role", "listbox");
  element.setAttribute("aria-label", "Blocks");
  element.hidden = true;
  document.body.append(element);

  const hasIslands = (view: EditorView) => {
    let found = false;
    view.state.selection.$from.parent.forEach((child) => {
      if (child.type === N.inline_island && !child.attrs.decoration) found = true;
    });
    return found;
  };
  const liftOut = (view: EditorView) => {
    for (let step = 0; step < 10; step++) {
      const { $from } = view.state.selection;
      if ($from.depth >= 2 && $from.node(-1).type === N.list_item) {
        if (!liftListItem(N.list_item!)(view.state, view.dispatch)) break;
      } else if ($from.depth >= 1 && $from.node(-1).type === N.blockquote) {
        if (!lift(view.state, view.dispatch)) break;
      } else break;
    }
  };
  const setBlock = (type: NodeType, attrs?: Record<string, unknown>) => (view: EditorView, from: number, to: number) => {
    view.dispatch(view.state.tr.delete(from, to));
    if (type === N.code_block && hasIslands(view)) {
      onBlocked("This text has a footnote or component in it, so it can't become code.");
      return;
    }
    liftOut(view);
    setBlockType(type, attrs)(view.state, view.dispatch);
  };
  const wrap = (command: (type: NodeType) => Command, type: NodeType) => (view: EditorView, from: number, to: number) => {
    view.dispatch(view.state.tr.delete(from, to));
    const { $from } = view.state.selection;
    const list = $from.depth >= 2 && $from.node(-1).type === N.list_item ? $from.node(-2) : null;
    if (list && (type === N.bullet_list || type === N.ordered_list)) {
      if (list.type === type) return;
      const item = $from.node(-1);
      const topLevel = $from.depth === 3 || $from.node(-3).type === N.container;
      const last = $from.index(-2) === list.childCount - 1;
      if (topLevel && last && item.childCount === 1 && list.childCount > 1) {
        liftListItem(N.list_item!)(view.state, view.dispatch);
        command(type)(view.state, view.dispatch);
        return;
      }
      const pos = $from.before(-2);
      view.dispatch(view.state.tr.setNodeMarkup(pos, type, type === N.ordered_list ? { start: 1, src: list.attrs.src, uid: list.attrs.uid } : { src: list.attrs.src, uid: list.attrs.uid }));
      return;
    }
    liftOut(view);
    command(type)(view.state, view.dispatch);
  };
  const insertBlock = (make: () => PMNode) => (view: EditorView, from: number, to: number) => {
    view.dispatch(view.state.tr.delete(from, to));
    const { $from } = view.state.selection;
    const empty = $from.parent.content.size === 0;
    const start = $from.before();
    const end = $from.after();
    const tr = empty ? view.state.tr.replaceWith(start, end, [make(), N.paragraph!.create()]) : view.state.tr.insert(end, [make(), N.paragraph!.create()]);
    const after = (empty ? start : end) + make().nodeSize;
    view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(Math.min(after + 1, tr.doc.content.size)))).scrollIntoView());
  };

  const CHOICES: BlockChoice[] = [
    { kind: "paragraph", glyph: "¶", label: "Text", keywords: "text paragraph plain", run: setBlock(N.paragraph!) },
    { kind: "h1", glyph: "H1", label: "Heading 1", keywords: "heading h1 title", run: setBlock(N.heading!, { level: 1 }) },
    { kind: "h2", glyph: "H2", label: "Heading 2", keywords: "heading h2", run: setBlock(N.heading!, { level: 2 }) },
    { kind: "h3", glyph: "H3", label: "Heading 3", keywords: "heading h3", run: setBlock(N.heading!, { level: 3 }) },
    { kind: "bullet", glyph: "•", label: "Bulleted list", keywords: "bulleted list bullet unordered ul", run: wrap(wrapInList, N.bullet_list!) },
    { kind: "numbered", glyph: "1.", label: "Numbered list", keywords: "numbered list ordered ol", run: wrap(wrapInList, N.ordered_list!) },
    { kind: "quote", glyph: "❝", label: "Quote", keywords: "quote blockquote", run: wrap(wrapIn, N.blockquote!) },
    { kind: "code", glyph: "</>", label: "Code block", keywords: "code block fence snippet", run: setBlock(N.code_block!) },
    { kind: "divider", glyph: "—", label: "Divider", keywords: "divider rule hr line separator", run: insertBlock(() => N.horizontal_rule!.create()) },
    {
      kind: "table",
      glyph: "▦",
      label: "Table",
      keywords: "table grid",
      run: (view, from, to) => {
        const row = (type: NodeType) => N.table_row!.create(null, [type.create(), type.create()]);
        insertBlock(() => N.table!.create(null, [row(N.table_header!), row(N.table_cell!)]))(view, from, to);
        const { $from } = view.state.selection;
        const tableEnd = $from.before();
        const table = view.state.doc.resolve(tableEnd).nodeBefore;
        if (table?.type === N.table) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, tableEnd - table.nodeSize + 3)));
      },
    },
  ];

  let open: { from: number; index: number; visible: BlockChoice[] } | null = null;

  const render = (view: EditorView) => {
    if (!open) return;
    const scrolled = element.scrollTop;
    element.replaceChildren(
      ...open.visible.map((choice, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "option");
        button.setAttribute("aria-selected", String(index === open!.index));
        const glyph = document.createElement("span");
        glyph.className = "nbr-glyph";
        glyph.textContent = choice.glyph;
        button.append(glyph, choice.label);
        if (SYNTAX[choice.kind]) {
          const syntax = document.createElement("span");
          syntax.className = "nbr-syntax";
          syntax.textContent = SYNTAX[choice.kind]!;
          button.append(syntax);
        }
        button.addEventListener("mousedown", (event) => {
          event.preventDefault();
          choose(view, choice);
        });
        return button;
      }),
    );
    const coords = view.coordsAtPos(open.from);
    element.style.maxHeight = "";
    element.hidden = false;
    const natural = element.offsetHeight;
    const roomBelow = window.innerHeight - coords.bottom - 12;
    const roomAbove = coords.top - stickyTop() - 12;
    const downward = natural <= roomBelow || roomBelow >= roomAbove;
    const height = Math.min(natural, Math.max(120, downward ? roomBelow : roomAbove));
    if (height < natural) element.style.maxHeight = `${height}px`;
    const top = downward ? coords.bottom + 6 : coords.top - height - 6;
    element.style.left = `${coords.left + window.scrollX}px`;
    element.style.top = `${top + window.scrollY}px`;
    const selected = element.children[open.index] as HTMLElement;
    const above = selected.offsetTop;
    const below = above + selected.offsetHeight - element.clientHeight;
    element.scrollTop = Math.max(below, Math.min(above, scrolled));
    announce(open.visible[open.index]!.label);
  };

  const close = () => {
    if (open) announce("");
    open = null;
    element.hidden = true;
  };

  const choose = (view: EditorView, choice: BlockChoice) => {
    if (!open) return;
    const from = open.from;
    const to = view.state.selection.from;
    close();
    choice.run(view, from, to);
    view.focus();
  };

  return {
    update(view: EditorView, tr: Transaction) {
      const { $from, empty } = view.state.selection;
      if (!empty || $from.parent.type === N.code_block || inCell(view.state)) return close();
      if (open) {
        const from = tr.mapping.map(open.from);
        const text = view.state.doc.textBetween(from, Math.max(from, $from.pos), "\n");
        if (!text.startsWith("/") || $from.pos <= from || /\s{2}|\n/.test(text)) return close();
        const words = text.slice(1).toLowerCase().replace(/ /g, " ").split(/\s+/).filter(Boolean);
        const visible = CHOICES.filter((choice) => choice.when?.(view) !== false && words.every((word) => `${choice.keywords} ${choice.label.toLowerCase()}`.includes(word)));
        if (!visible.length) return close();
        open = { from, index: Math.min(open.index, visible.length - 1), visible };
        render(view);
        return;
      }
      if (!tr.docChanged || tr.getMeta("nbr-sync") || tr.getMeta("history$")) return;
      const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 2), $from.parentOffset, "\n");
      if (before.endsWith("/") && (before.length === 1 || /\s/.test(before[0]!))) {
        open = { from: $from.pos - 1, index: 0, visible: CHOICES.filter((choice) => choice.when?.(view) !== false) };
        render(view);
      }
    },
    key(view: EditorView, event: KeyboardEvent): boolean {
      if (!open) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        open.index = (open.index + (event.key === "ArrowDown" ? 1 : -1) + open.visible.length) % open.visible.length;
        render(view);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        choose(view, open.visible[open.index]!);
        return true;
      }
      if (event.key === "Escape") {
        close();
        return true;
      }
      return false;
    },
    extend(extra: BlockChoice[]) {
      for (const choice of extra) if (!CHOICES.some((existing) => existing.kind === choice.kind)) CHOICES.push(choice);
    },
    destroy() {
      element.remove();
    },
  };
}


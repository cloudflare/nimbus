import { Selection } from "prosemirror-state";
import type { Shift } from "../apply.js";
import type { Bus, EditorOptions } from "./index.js";

interface PropEntry {
  file: number;
  kind: "attribute" | "frontmatter" | "text";
  component: string | null;
  name: string;
  value: string;
  raw: string;
  start: number;
  end: number;
  item?: boolean;
}

interface PropField {
  entry: PropEntry;
  expected: string;
  element: HTMLElement;
  timer?: ReturnType<typeof setTimeout>;
  saving?: Promise<void>;
  removing?: boolean;
  finish?: (commit: boolean) => void;
  rewind?: boolean;
  cleanup: () => void;
}

interface FieldsOptions extends Pick<EditorOptions, "post" | "toast" | "onSaved" | "region"> {
  bus: Bus;
  bases: Map<number, string>;
  doubted: Set<number>;
  files: () => number[];
  root: () => HTMLElement;
  removeItem: (at: () => { file: number; start: number; end: number }, element: HTMLElement) => Promise<boolean>;
}

const flatText = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

const leafMatches = (scope: ParentNode, value: string, accept: (element: HTMLElement) => boolean) =>
  [...scope.querySelectorAll<HTMLElement>("*")].filter(
    (element) =>
      flatText(element.textContent) === value &&
      ![...element.children].some((child) => flatText(child.textContent) === value) &&
      !element.closest("pre, code, script, style, .nbr-toast, .nbr-pill, .nbr-toolbar2, .nbr-menu2") &&
      accept(element),
  );

/** Runs one save at a time for the whole page, since each save moves the others' places in the file. */
export async function takeTurn(bus: Bus, save: () => Promise<void>): Promise<void> {
  while (bus.saving) await bus.saving;
  const work = save();
  bus.saving = work
    .catch(() => {})
    .then(() => {
      bus.saving = null;
    });
  await work;
}

export function createFields({ post, toast, onSaved, region, bus, bases, doubted, files, root, removeItem }: FieldsOptions) {
  let fields: PropField[] = [];
  let closed = false;
  let relocations = 0;
  let moving = false;
  let latest = 0;
  let mounted = false;

  const removes = (event: KeyboardEvent, field: PropField, text: string) => (event.key === "Backspace" || event.key === "Delete") && !event.repeat && Boolean(field.entry.item) && !text;

  function next(field: PropField): boolean {
    if (bus.step?.(field.element, true, true)) return true;
    if (field.entry.kind !== "frontmatter") return false;
    const description = field.entry.name === "title" ? fields.find((other) => other.entry.kind === "frontmatter" && other.entry.name === "description") : undefined;
    if (description) {
      description.element.focus();
      window.getSelection()?.selectAllChildren(description.element);
      window.getSelection()?.collapseToEnd();
      return true;
    }
    const page = [...bus.members].map((member) => member.view()).find((view) => view.dom === root());
    if (!page) return false;
    page.focus();
    page.dispatch(page.state.tr.setSelection(Selection.atStart(page.state.doc)).scrollIntoView());
    return true;
  }

  async function drop(field: PropField) {
    clearTimeout(field.timer);
    field.removing = true;
    const { file } = field.entry;
    if (await removeItem(() => ({ file, start: field.entry.start, end: field.entry.end }), field.element)) return;
    field.removing = false;
    if (field.element.isConnected) field.element.textContent = field.entry.value;
  }

  function shift(file: number, results: Shift[]) {
    for (const field of fields) {
      if (field.entry.file !== file) continue;
      const moved = results.filter((result) => result.end <= field.entry.start).reduce((sum, result) => sum + result.delta, 0);
      field.entry.start += moved;
      field.entry.end += moved;
    }
  }

  function relocate(file: number, to: (offset: number) => number) {
    relocations++;
    for (const field of fields) {
      if (field.entry.file !== file) continue;
      field.entry.start = to(field.entry.start);
      field.entry.end = to(field.entry.end);
    }
  }

  function detach() {
    for (const field of fields) field.cleanup();
    fields = [];
  }

  const beside = (event: MouseEvent) => {
    const target = event.target;
    if (event.button || event.shiftKey || !(target instanceof HTMLElement) || target.isContentEditable || target.closest("a, button, summary, input, textarea, select, [role='tab']")) return;
    const onLine = fields.filter(({ element }) => {
      const box = element.getBoundingClientRect();
      const near = element.parentElement === target || element.parentElement?.parentElement === target;
      return near && element.isContentEditable && event.clientY >= box.top && event.clientY <= box.bottom;
    });
    if (onLine.length !== 1) return;
    const { element } = onLine[0]!;
    const box = element.getBoundingClientRect();
    const caret = document.caretRangeFromPoint(Math.min(Math.max(event.clientX, box.left + 1), box.right - 1), event.clientY);
    const selection = window.getSelection();
    event.preventDefault();
    element.focus();
    if (caret && element.contains(caret.startContainer)) return selection?.setBaseAndExtent(caret.startContainer, caret.startOffset, caret.startContainer, caret.startOffset);
    selection?.selectAllChildren(element);
    if (event.clientX < box.left) selection?.collapseToStart();
    else selection?.collapseToEnd();
  };
  if (!region) document.addEventListener("mousedown", beside, true);

  async function fetchEntries(ids: number[] = files()): Promise<PropEntry[] | null> {
    const wanted = [...new Set(ids)];
    if (region || !wanted.length) return null;
    return ((await post("props", { files: wanted })).entries as PropEntry[] | undefined) ?? [];
  }

  async function attach(): Promise<void> {
    const mine = ++latest;
    while (moving) await new Promise((resolve) => setTimeout(resolve, 25));
    if (mine !== latest) return;
    const at = relocations;
    const entries = await fetchEntries();
    if (mine !== latest) return;
    if (at !== relocations || moving) return mounted && fields.every((field) => field.element.isConnected) ? undefined : attach();
    mount(entries);
  }

  function hold(on: boolean) {
    moving = on;
    relocations++;
  }

  function mount(entries: PropEntry[] | null) {
    if (!entries || closed) return;
    latest++;
    mounted = true;
    detach();
    const editorRoot = root();
    const inChrome = (element: HTMLElement) => editorRoot.contains(element) && Boolean(element.closest("[contenteditable='false']")) && !element.closest("[data-nbr-content], .nbr-pm .nbr-pm");
    const groups = new Map<string, PropEntry[]>();
    for (const entry of entries) {
      const key = entry.kind === "frontmatter" ? `fm:${entry.name}:${entry.value}` : entry.kind === "text" ? `text:${entry.component}:${entry.value}` : `attr:${entry.value}`;
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    const texts = new Set<HTMLElement>();
    for (const [key, group] of [...groups].sort(([a], [b]) => Number(b.startsWith("text:")) - Number(a.startsWith("text:")))) {
      const value = group[0]!.value;
      if (!value) continue;
      let elements: HTMLElement[];
      if (key.startsWith("fm:title")) elements = leafMatches(document.body, value, (element) => element.tagName === "H1" && !editorRoot.contains(element));
      else if (key.startsWith("fm:description")) {
        const heading = document.querySelector("h1");
        const header = heading?.closest("[data-slot='page-header']") ?? heading?.parentElement?.parentElement;
        elements = header ? leafMatches(header, value, (element) => element.tagName === "P") : [];
      } else if (key.startsWith("text:")) {
        const tag = group[0]!.component?.toUpperCase();
        elements = leafMatches(editorRoot, value, (element) => element.tagName === tag && inChrome(element));
        if (elements.length === group.length) for (const element of elements) texts.add(element);
      } else elements = leafMatches(editorRoot, value, (element) => inChrome(element) && !texts.has(element));
      if (elements.length !== group.length) continue;
      group.forEach((entry, index) => fields.push(makeField(entry, elements[index]!)));
    }
  }

  function save(field: PropField) {
    clearTimeout(field.timer);
    field.saving = (field.saving ?? Promise.resolve()).then(() => takeTurn(bus, () => write(field)));
    return field.saving;
  }

  function makeOverlayField(entry: PropEntry, element: HTMLElement): PropField {
    const field: PropField = { entry: { ...entry }, expected: entry.raw, element, cleanup: () => {} };
    element.setAttribute("data-nbr-prop", "");
    let wasSelected = false;
    const onDown = () => {
      wasSelected = element.getAttribute("aria-selected") === "true";
    };
    const onClick = (event: MouseEvent) => {
      if (wasSelected) open(event);
    };
    const open = (event: Event) => {
      if (document.querySelector(".nbr-prop-input")) return;
      event.preventDefault();
      event.stopPropagation();
      const style = getComputedStyle(element);
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      const input = document.createElement("input");
      input.className = "nbr-prop-input";
      input.value = flatText(element.textContent);
      const typography = {
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        fontFeatureSettings: style.fontFeatureSettings,
      };
      const ruler = document.createElement("span");
      Object.assign(ruler.style, typography, { position: "absolute", visibility: "hidden", whiteSpace: "pre", left: "-9999px", top: "0" });
      document.body.append(ruler);
      const fit = () => {
        ruler.textContent = input.value || " ";
        input.style.width = `${Math.ceil(ruler.getBoundingClientRect().width) + 4}px`;
        input.scrollLeft = 0;
      };
      Object.assign(input.style, typography, {
        position: "absolute",
        left: `${text.left + window.scrollX}px`,
        top: `${text.top + window.scrollY}px`,
        height: `${text.height}px`,
        padding: "0",
        color: style.color,
        background: "transparent",
        textAlign: "left",
      });
      fit();
      const previousColor = element.style.color;
      element.style.color = "transparent";
      document.body.append(input);
      input.addEventListener("input", () => {
        bus.edits++;
        fit();
      });
      input.focus();
      input.select();
      let done = false;
      const onResize = () => finish(true);
      window.addEventListener("resize", onResize);
      const finish = (commit: boolean) => {
        if (done) return;
        field.finish = undefined;
        done = true;
        window.removeEventListener("resize", onResize);
        const value = input.value.replace(/\s+/g, " ").trim();
        input.remove();
        ruler.remove();
        element.style.color = previousColor;
        if (commit && !value) toast("A label can't be empty, so it was put back.");
        if (!commit || !value || value === field.entry.value) {
          element.focus();
          return;
        }
        element.textContent = value;
        element.focus();
        bus.edits++;
        void save(field);
      };
      field.finish = finish;
      input.addEventListener("keydown", (keyEvent) => {
        keyEvent.stopPropagation();
        if (keyEvent.isComposing) return;
        if (keyEvent.key === "Tab") {
          keyEvent.preventDefault();
          finish(true);
        } else if ((keyEvent.metaKey || keyEvent.ctrlKey) && keyEvent.shiftKey && (keyEvent.key === "ArrowDown" || keyEvent.key === "ArrowUp")) {
          keyEvent.preventDefault();
        } else if (removes(keyEvent, field, input.value)) {
          keyEvent.preventDefault();
          finish(false);
          void drop(field);
        } else if (keyEvent.key === "Enter" || keyEvent.key === "Escape") {
          keyEvent.preventDefault();
          finish(true);
        }
      });
      input.addEventListener("blur", () => finish(true));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F2") open(event);
      else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !event.shiftKey && bus.step?.(element, event.key === "ArrowDown")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    element.addEventListener("mousedown", onDown);
    element.addEventListener("click", onClick);
    element.addEventListener("dblclick", open);
    element.addEventListener("keydown", onKey);
    field.cleanup = () => {
      field.finish?.(false);
      element.removeEventListener("mousedown", onDown);
      element.removeEventListener("click", onClick);
      element.removeEventListener("dblclick", open);
      element.removeEventListener("keydown", onKey);
      element.removeAttribute("data-nbr-prop");
    };
    return field;
  }

  function makeField(entry: PropEntry, outer: HTMLElement): PropField {
    if (outer.closest("button")) return makeOverlayField(entry, outer.closest("button") as HTMLElement);
    let element = outer;
    if (outer.getAttribute("contenteditable") === "false" || outer.tagName === "SUMMARY") {
      element = document.createElement("span");
      element.append(...outer.childNodes);
      outer.append(element);
    }
    const field: PropField = { entry: { ...entry }, expected: entry.raw, element, cleanup: () => {} };
    element.setAttribute("contenteditable", "plaintext-only");
    element.setAttribute("data-nbr-prop", "");
    element.spellcheck = false;
    let resting = flatText(element.textContent);
    const onFocus = () => {
      resting = flatText(element.textContent);
    };
    const onInput = (event: Event) => {
      field.rewind = (event as InputEvent).inputType === "historyUndo";
      bus.edits++;
      clearTimeout(field.timer);
      field.timer = setTimeout(() => void save(field), 600);
    };
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === "Tab") {
        event.preventDefault();
        if (event.shiftKey) bus.step?.(element, false);
        else next(field);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        bus.moveFrom?.(element, event.key === "ArrowDown" ? 1 : -1);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "z" && flatText(element.textContent) === resting) {
        event.preventDefault();
        void save(field).then(() => bus.undoFrom?.(element));
        return;
      }
      if (removes(event, field, flatText(element.textContent))) {
        event.preventDefault();
        void drop(field);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        const range = document.createRange();
        range.selectNodeContents(element);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
        return;
      }
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        if (event.key === "Escape") void save(field);
        else if (!next(field)) element.blur();
        return;
      }
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !event.shiftKey && bus.step?.(element, event.key === "ArrowDown")) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (element.closest("a, summary")) event.preventDefault();
    };
    const onPaste = (event: ClipboardEvent) => {
      event.preventDefault();
      document.execCommand("insertText", false, (event.clipboardData?.getData("text/plain") ?? "").replace(/\s*[\r\n]+\s*/g, " "));
    };
    const onBlur = () => void save(field);
    element.addEventListener("focus", onFocus);
    element.addEventListener("input", onInput);
    element.addEventListener("keydown", onKey);
    element.addEventListener("keyup", onKeyUp);
    element.addEventListener("click", onClick);
    element.addEventListener("paste", onPaste);
    element.addEventListener("blur", onBlur);
    field.cleanup = () => {
      clearTimeout(field.timer);
      element.removeEventListener("focus", onFocus);
      element.removeEventListener("input", onInput);
      element.removeEventListener("keydown", onKey);
      element.removeEventListener("keyup", onKeyUp);
      element.removeEventListener("click", onClick);
      element.removeEventListener("paste", onPaste);
      element.removeEventListener("blur", onBlur);
      element.removeAttribute("contenteditable");
      element.removeAttribute("data-nbr-prop");
      element.removeAttribute("spellcheck");
      if (element !== outer) element.replaceWith(...element.childNodes);
    };
    return field;
  }

  async function write(field: PropField) {
    const value = flatText(field.element.textContent);
    if (field.removing || value === field.entry.value) return;
    const { entry } = field;
    if (!value) {
      if (document.activeElement === field.element) return;
      toast(entry.kind === "text" ? "This text can't be empty, so it was put back." : "A title can't be empty, so it was put back.");
      field.element.textContent = entry.value;
      return;
    }
    const result = await post("prop", { file: entry.file, kind: entry.kind, name: entry.name, start: entry.start, end: entry.end, expected: field.expected, value, rewind: field.rewind === true });
    field.rewind = false;
    if (result.status !== "saved") {
      if (result.status === "stale") {
        toast("This page changed on disk, so that edit wasn't saved. Showing the latest.");
        await bus.reloadAll();
      } else {
        toast("That text can't be written as-is, so it was undone.");
        field.element.textContent = entry.value;
      }
      return;
    }
    if (bases.has(entry.file) && bases.get(entry.file) !== result.prior) doubted.add(entry.file);
    if (typeof result.rev === "string") bases.set(entry.file, result.rev);
    bus.record(result);
    const moved: Shift = { start: Number(result.from), end: Number(result.to), delta: Number(result.delta), ranges: [] };
    for (const member of bus.members) member.shift(entry.file, [moved]);
    field.entry = { ...entry, value, raw: String(result.raw), start: Number(result.start), end: Number(result.end) };
    field.expected = String(result.raw);
    if (entry.kind === "frontmatter" && entry.name === "title") document.title = document.title.replace(entry.value, () => value);
    onSaved?.();
  }

  return {
    attach,
    fetchEntries,
    mount,
    detach,
    close: () => {
      closed = true;
      document.removeEventListener("mousedown", beside, true);
      for (const field of fields) if (!flatText(field.element.textContent)) field.element.textContent = field.entry.value;
      detach();
    },
    shift,
    relocate,
    hold,
    flush: () => {
      for (const field of fields) field.finish?.(true);
      return Promise.all(fields.map(save));
    },
    busy: () => fields.some((field) => field.timer !== undefined && field.element.isConnected && document.activeElement === field.element),
  };
}

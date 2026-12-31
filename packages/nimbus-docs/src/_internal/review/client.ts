import type { ReviewShortcut } from "./shortcut.js";

type Post = (action: string, body?: Record<string, unknown>) => Promise<Record<string, unknown> & { status: string }>;

type Editor = {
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
};

type EditorModule = {
  startEditor(options: {
    root: HTMLElement;
    post: Post;
    toast: (message: string, sticky?: boolean) => void;
    onSaved?: () => void;
    onMerged?: () => void;
    carry?: (root: Element) => () => void;
  }): Promise<Editor>;
};

export function reviewClient(
  token: string,
  hot: { on(event: string, listener: (data?: { files?: number[]; revs?: Record<string, string | null> }) => void): void } | undefined,
  contentChanged: string,
  loadEditor: () => Promise<EditorModule>,
  keys: ReviewShortcut | null,
): void {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const needs = keys && { meta: keys.meta || (keys.mod && mac), ctrl: keys.ctrl || (keys.mod && !mac), alt: keys.alt, shift: keys.shift };
  const keysLabel =
    keys && needs
      ? mac
        ? `${needs.ctrl ? "⌃" : ""}${needs.alt ? "⌥" : ""}${needs.shift ? "⇧" : ""}${needs.meta ? "⌘" : ""}${keys.key}`
        : [needs.ctrl && "Ctrl", needs.alt && "Alt", needs.shift && "Shift", needs.meta && "Meta", keys.key].filter(Boolean).join("+")
      : "";
  const STORAGE = "nimbus-review";
  const RETRY = "retry";
  const saved = () => {
    try {
      return sessionStorage.getItem(STORAGE);
    } catch {
      return null;
    }
  };
  const stored = saved() === "on" || saved() === RETRY;
  const remember = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(STORAGE, "on");
      else sessionStorage.removeItem(STORAGE);
    } catch {}
  };

  let editor: Editor | null = null;
  let reviewing = false;
  let leaving = false;
  let departing = false;
  window.addEventListener("beforeunload", () => {
    departing = true;
  });
  window.addEventListener("pageshow", () => {
    departing = false;
  });
  let ownWriteAt = 0;

  const post: Post = async (action, body = {}) => {
    const payload = JSON.stringify({ ...body, token });
    try {
      const response = await fetch(`/_nimbus/review/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
        keepalive: leaving && payload.length < 60_000,
        signal: AbortSignal.timeout(action === "activate" ? 600_000 : 15_000),
      });
      const json = (await response.json()) as Record<string, unknown> & { status: string };
      if (json.status === "saved") ownWriteAt = Date.now();
      return json;
    } catch {
      return { status: "error" };
    }
  };

  const style = document.createElement("style");
  style.textContent = `
    .nbr-pill, .nbr-toast {
      font-family: var(--nb-font-sans, system-ui, sans-serif);
      box-sizing: border-box;
    }
    .nbr-pill {
      position: fixed; left: 16px; bottom: 16px; z-index: 2147483000;
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px 6px 10px; border-radius: 999px;
      background: var(--nb-card, #fff); color: var(--nb-foreground, #111);
      border: 1px solid var(--nb-border, #e5e5e5);
      box-shadow: var(--nb-shadow, 0 1px 3px rgb(0 0 0 / 0.1));
      font-size: 13px; font-weight: 500; cursor: pointer; user-select: none;
    }
    .nbr-pill:hover { border-color: var(--nb-border-strong, #ccc); }
    @media (max-width: 640px) {
      .nbr-pill { left: auto; right: 12px; bottom: 12px; padding: 10px; }
      .nbr-pill > :not(.nbr-dot) { display: none; }
    }
    .nbr-pill:focus-visible { outline: 2px solid var(--nb-ring, #2563eb); outline-offset: 2px; }
    .nbr-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--nb-muted-foreground, #888); }
    .nbr-on .nbr-dot { background: var(--nb-success, #16a34a); }
    .nbr-pill kbd {
      font-family: var(--nb-font-mono, ui-monospace, monospace); font-size: 11px;
      color: var(--nb-muted-foreground, #666); border: 1px solid var(--nb-border, #e5e5e5);
      border-radius: 4px; padding: 0 4px;
    }
    .nbr-toast {
      position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 2147483001;
      padding: 6px 12px; border-radius: 999px; font-size: 12px;
      background: var(--nb-foreground, #111); color: var(--nb-background, #fff);
      box-shadow: var(--nb-shadow, 0 1px 3px rgb(0 0 0 / 0.2));
    }
  `;
  document.head.append(style);

  const toast = (message: string, sticky = false) => {
    document.querySelector(".nbr-toast")?.remove();
    const element = document.createElement("div");
    element.className = "nbr-toast";
    element.setAttribute("role", "status");
    element.textContent = message;
    document.body.append(element);
    if (!sticky) setTimeout(() => element.remove(), 1800);
  };

  function contentRoot(doc: Document): Element | null {
    const stamps = [...doc.querySelectorAll("[data-nbr]")];
    if (!stamps.length) return null;
    let root: Element | null = stamps[0]!.parentElement;
    while (root && !stamps.every((stamp) => root!.contains(stamp))) root = root.parentElement;
    while (root?.closest("[data-nbr-wrapper], [data-nbr-decoration]")) root = root.closest("[data-nbr-wrapper], [data-nbr-decoration]")!.parentElement;
    while (
      root &&
      root.parentElement &&
      !["MAIN", "ARTICLE", "BODY"].includes(root.tagName) &&
      root.parentElement.querySelectorAll("[data-nbr]").length === stamps.length &&
      root.parentElement.children.length === 1
    )
      root = root.parentElement;
    return root;
  }

  const pill = document.createElement("div");
  pill.className = "nbr-pill";
  pill.setAttribute("role", "button");
  pill.tabIndex = 0;
  pill.setAttribute("aria-pressed", "false");
  pill.setAttribute("aria-label", "Review");
  const dot = document.createElement("span");
  dot.className = "nbr-dot";
  const label = document.createElement("span");
  label.textContent = "Review";
  pill.append(dot, label);
  if (keysLabel) {
    const shortcut = document.createElement("kbd");
    shortcut.textContent = keysLabel;
    pill.append(shortcut);
  }

  const OWN_UI = ".nbr-pill, .nbr-toast, .nbr-live, .nbr-toolbar2, .nbr-menu2, .nbr-table-add, .nbr-table-handle, .nbr-table-pick, .nbr-grip, .nbr-drop, .nbr-ghost, astro-dev-toolbar";
  const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
  const signature = (element: Element) =>
    [
      flat(element.textContent),
      ...[...element.querySelectorAll("[href], [value], [data-nb-slug]")].map(
        (node) => `${node.getAttribute("href") ?? ""}#${node.getAttribute("value") ?? ""}#${node.getAttribute("data-nb-slug") ?? ""}`,
      ),
      element.getAttribute("href") ?? "",
    ].join("\u0000");
  const LINKS = "a[href], area[href], [data-nb-slug]";
  const targets = (element: Element) =>
    [element, ...element.querySelectorAll(LINKS)]
      .filter((node) => node.matches(LINKS))
      .map((node) => `${node.getAttribute("href") ?? ""}#${node.getAttribute("data-nb-slug") ?? ""}`)
      .filter((target) => target !== "#")
      .join("\u0000");
  const served = (element: Element) => [...element.children].filter((child) => !child.matches(OWN_UI) && child.tagName !== "SCRIPT");
  const sameTags = (a: Element[], b: Element[]) => a.length === b.length && a.every((child, index) => child.tagName === b[index]!.tagName);
  const renderedOf = (live: Element[], rendered: Element[]) => {
    const first: number[] = [];
    let at = 0;
    for (const child of rendered) {
      while (at < live.length && live[at]!.tagName !== child.tagName) at++;
      if (at === live.length) return null;
      first.push(at++);
    }
    at = live.length - 1;
    for (let index = rendered.length - 1; index >= 0; index--) {
      while (at >= 0 && live[at]!.tagName !== rendered[index]!.tagName) at--;
      if (at !== first[index]) return null;
      at--;
    }
    return first.map((index) => live[index]!);
  };

  type Anchors = { editor: Element; before: Element; after: Element };
  function replacementsIn(live: Element, before: Element, after: Element, anchors: Anchors): [Element, Element][] | null {
    if (live === anchors.editor) return before === anchors.before && after === anchors.after ? [] : null;
    if (live.matches(OWN_UI)) return [];
    if (!live.contains(anchors.editor)) {
      if (signature(before) === signature(after)) return [];
      if (targets(before)) return targets(live) === targets(before) ? [[live, after]] : null;
      return flat(before.textContent) && signature(live) === signature(before) ? [[live, after]] : null;
    }
    const beforeChildren = served(before);
    const afterChildren = served(after);
    const liveChildren = served(live);
    const mine = liveChildren.findIndex((child) => child.contains(anchors.editor));
    const theirs = beforeChildren.findIndex((child) => child.contains(anchors.before));
    if (theirs < 0 || afterChildren.findIndex((child) => child.contains(anchors.after)) !== theirs) return null;
    if (!sameTags(beforeChildren, afterChildren) || liveChildren[mine]!.tagName !== beforeChildren[theirs]!.tagName) return null;
    const head = renderedOf(liveChildren.slice(0, mine), beforeChildren.slice(0, theirs));
    const tail = renderedOf(liveChildren.slice(mine + 1), beforeChildren.slice(theirs + 1));
    if (!head || !tail) return null;
    const replacements: [Element, Element][] = [];
    for (const [index, child] of [...head, liveChildren[mine]!, ...tail].entries()) {
      const inner = replacementsIn(child, beforeChildren[index]!, afterChildren[index]!, anchors);
      if (!inner) return null;
      replacements.push(...inner);
    }
    return replacements;
  }
  const replacementsOutside = (editorRoot: Element, before: Document | null, after: Document) => {
    if (!before) return null;
    const beforeRoot = contentRoot(before);
    const afterRoot = contentRoot(after);
    if (!beforeRoot || !afterRoot) return null;
    return replacementsIn(document.body, before.body, after.body, { editor: editorRoot, before: beforeRoot, after: afterRoot });
  };
  const replace = (replacements: [Element, Element][]) => {
    for (const [live, after] of replacements) live.replaceWith(document.importNode(after, true));
  };

  let lastRender: Document | null = null;
  const fetchPage = () =>
    fetch(location.href, { cache: "no-store", signal: AbortSignal.timeout(600_000) })
      .then((response) => response.text())
      .catch(() => "");
  const fetchRender = async () => {
    const html = await fetchPage();
    return html ? new DOMParser().parseFromString(html, "text/html") : null;
  };

  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshing = false;
  let refreshAgain = false;
  const runRefresh = async () => {
    if (refreshing) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    try {
      do {
        refreshAgain = false;
        await refreshDerived();
      } while (refreshAgain);
    } finally {
      refreshing = false;
    }
  };
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void runRefresh(), 500);
  };
  const remountComponents = () => document.dispatchEvent(new Event("nimbus:remount"));

  const fragment = (hash: string) => {
    try {
      return decodeURIComponent(hash);
    } catch {
      return hash;
    }
  };
  const rebindHeadingLinks = (editorRoot: Element) => {
    const ids = new Set([...editorRoot.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]")].map((heading) => heading.id));
    const regions = new Set<Element>();
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      if (editorRoot.contains(link) || link.closest(OWN_UI) || !ids.has(fragment(link.hash.slice(1)))) continue;
      let region: Element = link;
      while (region.parentElement && !region.parentElement.contains(editorRoot) && region.parentElement !== document.body) region = region.parentElement;
      regions.add(region);
    }
    for (const region of regions) region.replaceWith(region.cloneNode(true));
    if (regions.size) remountComponents();
  };

  async function refreshDerived() {
    const current = editor;
    if (!current) return;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (editor !== current || current.busy()) return;
      const fresh = await fetchRender();
      if (refreshAgain) return;
      const freshRoot = fresh && contentRoot(fresh);
      if (!fresh || !freshRoot) return;
      const headings = [...freshRoot.querySelectorAll("h1[data-nbr], h2[data-nbr], h3[data-nbr], h4[data-nbr], h5[data-nbr], h6[data-nbr]")];
      const texts = current.headingTexts(headings);
      const wanted = current.headings();
      const aligned = texts.length === wanted.length && texts.every((text, index) => text === wanted[index]);
      const stamps = new Set(
        [...freshRoot.querySelectorAll("[data-nbr], [data-nbr-code]")].map((stamp) => (stamp.getAttribute("data-nbr") ?? stamp.getAttribute("data-nbr-code")!).split(".").slice(0, 2).join(".")),
      );
      const stamped = new Set([...stamps].map((stamp) => stamp.split(".")[0]));
      const caughtUp = current.files().every((file) => {
        const rev = current.revision(file);
        return rev === undefined || !stamped.has(String(file)) || stamps.has(`${file}.${rev}`);
      });
      if (!caughtUp || !aligned || current.pending()) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      if (editor !== current || current.busy()) return;
      current.syncHeadingIds(headings.map((heading) => heading.id || null));
      if (document.activeElement?.hasAttribute("data-nbr-prop")) {
        document.addEventListener("focusout", scheduleRefresh, { once: true });
        return;
      }
      const replacements = replacementsOutside(current.root(), lastRender, fresh);
      if (!replacements) return;
      lastRender = fresh;
      replace(replacements);
      if (replacements.length) {
        remountComponents();
        await current.attachProps();
      }
      return;
    }
  }

  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  let awaited: Record<number, string> | null = null;
  let revisionTimer: ReturnType<typeof setTimeout> | undefined;
  let outsideEditAt = 0;
  const checkRevisions = () => {
    const current = editor;
    if (!current || !awaited) return;
    if (current.busy() || current.pending()) {
      revisionTimer = setTimeout(checkRevisions, 100);
      return;
    }
    const expected = awaited;
    awaited = null;
    if (Object.entries(expected).every(([file, rev]) => current.revision(Number(file)) === rev)) return;
    outsideEditAt = Date.now();
    scheduleReload(0);
  };
  const scheduleReload = (delay: number, attempts = 40) => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void reloadWhenIdle(attempts), delay);
  };

  async function reloadWhenIdle(attempts: number) {
    const current = editor;
    if (!current) return;
    if (current.busy()) return scheduleReload(1000, attempts);
    const since = current.edits();
    const html = await fetchPage();
    if (editor !== current) return;
    const done = await current.reload(html, since);
    if (editor !== current) return;
    if (done) rebindHeadingLinks(current.root());
    else if (since !== current.edits()) scheduleReload(1000);
    else if (attempts > 1) scheduleReload(1000, attempts - 1);
  }

  const LEAVES = "p:not(li p, td p, th p), h1, h2, h3, h4, h5, h6, li, td, th, dt, dd, summary";
  const keepPlace = (root: Element) => {
    const leaves = () => {
      const seen = new Map<string, number>();
      return [...root.querySelectorAll(LEAVES)]
        .filter((leaf) => leaf.getClientRects().length)
        .map((leaf) => {
          const text = flat(
            [...leaf.childNodes]
              .filter((node) => !(node instanceof Element && node.matches(".heading-anchor")))
              .map((node) => node.textContent)
              .join(""),
          );
          const name = `${leaf.tagName}\u0000${text}`;
          const nth = seen.get(name) ?? 0;
          seen.set(name, nth + 1);
          return { leaf, text, key: `${name}\u0000${nth}` };
        });
    };
    let marks: { key: string; top: number }[] = [];
    const note = () => {
      const all = leaves();
      const first = all.findIndex(({ leaf }) => leaf.getBoundingClientRect().top >= 0);
      const from = first === -1 ? Math.max(0, all.length - 1) : first;
      marks = all
        .slice(from, from + 6)
        .filter(({ text }) => text)
        .map(({ leaf, key }) => ({ key, top: leaf.getBoundingClientRect().top }));
    };
    let queued = false;
    const scrolled = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        note();
      });
    };
    const settle = () => {
      const all = new Map(leaves().map(({ leaf, key }) => [key, leaf]));
      const mark = marks.find(({ key }) => all.has(key));
      const moved = mark ? all.get(mark.key)!.getBoundingClientRect().top - mark.top : 0;
      if (moved) window.scrollBy({ top: moved, behavior: "instant" });
    };
    note();
    return { scrolled, settle };
  };

  const carryState = (root: Element) => {
    const tabsOf = (list: Element) => [...list.querySelectorAll<HTMLElement>("[role='tab']")];
    const kinds = [
      { all: "[role='tablist']", key: (list: Element) => tabsOf(list).map((tab) => tab.textContent?.trim()).join("\n"), read: (list: Element) => tabsOf(list).findIndex((tab) => tab.getAttribute("aria-selected") === "true") },
      { all: "details", key: (details: Element) => details.querySelector("summary")?.textContent ?? "", read: (details: Element) => Number((details as HTMLDetailsElement).open) },
      { all: "pre", key: (block: Element) => block.textContent ?? "", read: (block: Element) => block.scrollLeft },
    ];
    const kept = kinds.map(({ all, key, read }) => {
      const values = new Map<string, number[]>();
      const order = [...root.querySelectorAll(all)].map((element) => {
        values.set(key(element), [...(values.get(key(element)) ?? []), read(element)]);
        return read(element);
      });
      return { values, order };
    });
    const write = [
      (list: Element, value: number) => {
        const tab = tabsOf(list)[value];
        if (!tab || tab.getAttribute("aria-selected") === "true") return;
        tab.focus = () => {};
        tab.click();
        delete (tab as { focus?: unknown }).focus;
      },
      (details: Element, value: number) => void ((details as HTMLDetailsElement).open = Boolean(value)),
      (block: Element, value: number) => void (block.scrollLeft = value),
    ];
    return () =>
      kinds.forEach(({ all, key }, index) => {
        const { values, order } = kept[index]!;
        const now = [...root.querySelectorAll(all)];
        now.forEach((element, place) => {
          const value = values.get(key(element))?.shift() ?? (now.length === order.length ? order[place] : undefined);
          if (value !== undefined) write[index]!(element, value);
        });
      });
  };

  const still = () => {
    const page = document.documentElement;
    page.setAttribute("data-nbr-still", "");
    requestAnimationFrame(() => requestAnimationFrame(() => page.removeAttribute("data-nbr-still")));
  };

  let plainClass = "";
  const mount = async (): Promise<boolean> => {
    if (editor) return true;
    const root = contentRoot(document) as HTMLElement | null;
    if (!root) return false;
    const module = await loadEditor();
    lastRender = await fetchRender();
    plainClass = root.className;
    const place = keepPlace(root);
    const carry = carryState(root);
    const resized = new ResizeObserver(place.settle);
    resized.observe(root);
    window.addEventListener("scroll", place.scrolled, { passive: true });
    try {
      const started = await module.startEditor({ root, post, toast, onSaved: scheduleRefresh, onMerged: () => scheduleReload(1000), carry: carryState });
      if (!root.isConnected) {
        started.destroy();
        return false;
      }
      editor = started;
      still();
      rebindHeadingLinks(editor.root());
      remountComponents();
      carry();
      place.settle();
    } finally {
      window.removeEventListener("scroll", place.scrolled);
      requestAnimationFrame(() => requestAnimationFrame(() => resized.disconnect()));
    }
    return true;
  };
  let mounting: Promise<boolean> | null = null;
  const mountEditor = (): Promise<boolean> =>
    (mounting ??= mount().finally(() => {
      mounting = null;
    }));

  const show = (on: boolean) => {
    reviewing = on;
    remember(on);
    pill.classList.toggle("nbr-on", on);
    pill.setAttribute("aria-pressed", String(on));
    label.textContent = on ? "Reviewing" : "Review";
    pill.setAttribute("aria-label", label.textContent);
  };

  const leave = async () => {
    await mounting?.catch(() => false);
    const current = editor;
    if (!current) return show(false);
    let fresh: Document | null = null;
    let settled = false;
    for (let round = 0; round < 5 && !settled; round++) {
      const since = current.edits();
      fresh = await current.latest().catch(() => null);
      settled = since === current.edits() && !current.pending();
    }
    if (editor !== current || !settled) return;
    const root = current.root();
    const freshRoot = fresh && contentRoot(fresh);
    const replacements = fresh && replacementsOutside(root, lastRender, fresh);
    if (!fresh || !freshRoot || !replacements || !root.isConnected || freshRoot.tagName !== root.tagName || freshRoot.className !== plainClass) {
      remember(false);
      location.reload();
      return;
    }
    const scratch = document.createElement("div");
    scratch.innerHTML = freshRoot.innerHTML;
    const place = keepPlace(root);
    const carry = carryState(root);
    still();
    editor = null;
    current.destroy();
    root.replaceChildren(...scratch.childNodes);
    for (const { name } of [...root.attributes]) root.removeAttribute(name);
    for (const { name, value } of freshRoot.attributes) root.setAttribute(name, value);
    replace(replacements);
    rebindHeadingLinks(root);
    remountComponents();
    carry();
    place.settle();
    show(false);
  };

  const enter = async () => {
    departing = false;
    if (!saved()) remember(true);
    const preparing = setTimeout(() => toast("Preparing review mode…", true), 400);
    const result = await post("activate");
    clearTimeout(preparing);
    if (departing) return;
    if (!result.activated) document.querySelector(".nbr-toast")?.remove();
    if (result.status !== "ok") {
      remember(false);
      toast("Review mode isn't available on this server.");
      return;
    }
    if (result.activated) {
      toast("Preparing review mode…", true);
      setTimeout(() => location.reload(), 400);
      return;
    }
    if (!(await mountEditor())) {
      const fresh = await fetchRender();
      if (departing) return;
      if (saved() !== RETRY && !contentRoot(document) && fresh && contentRoot(fresh)) {
        try {
          sessionStorage.setItem(STORAGE, RETRY);
        } catch {}
        location.reload();
        return;
      }
      remember(false);
      toast("There's nothing on this page to review.");
      return;
    }
    show(true);
  };

  let toggling = false;
  const setReviewing = async (on: boolean) => {
    if (toggling) return;
    toggling = true;
    try {
      await (on ? enter() : leave());
    } finally {
      toggling = false;
    }
  };

  pill.addEventListener("click", () => void setReviewing(!reviewing));
  pill.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    void setReviewing(!reviewing);
  });
  document.body.append(pill);

  if (keys && needs)
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.code !== keys.code || event.metaKey !== needs.meta || event.ctrlKey !== needs.ctrl || event.altKey !== needs.alt || event.shiftKey !== needs.shift) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        void setReviewing(!reviewing);
      },
      true,
    );

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element;
      if (editor && target.closest("a") && target.closest(".nbr-pm")) event.preventDefault();
    },
    true,
  );

  document.addEventListener("astro:before-preparation", (event) => {
    const current = editor;
    if (!current) return;
    const navigation = event as Event & { loader: () => Promise<void> };
    const load = navigation.loader;
    navigation.loader = async () => {
      await current.flush();
      await load();
    };
  });
  document.addEventListener("astro:before-swap", () => {
    editor?.destroy();
    editor = null;
  });
  document.addEventListener("astro:after-swap", () => {
    if (!style.isConnected) document.head.append(style);
    if (!pill.isConnected) document.body.append(pill);
  });
  document.addEventListener("astro:page-load", () => {
    if (!reviewing || editor) return;
    const earlier = mounting;
    if (earlier) void earlier.then(() => reviewing && !editor && mountEditor());
    else void mountEditor();
  });

  window.addEventListener("pagehide", () => {
    if (!editor?.busy()) return;
    leaving = true;
    void editor.flush();
  });

  hot?.on(contentChanged, (data) => {
    const own = Date.now() - ownWriteAt < 2500;
    if (!reviewing) {
      if (!own) return location.reload();
      const revisions = (doc: Document) => [...new Set([...doc.querySelectorAll("[data-nbr]")].map((stamp) => stamp.getAttribute("data-nbr")!.split(".").slice(0, 2).join(".")))].sort().join();
      setTimeout(() => void fetchRender().then((fresh) => (!fresh || revisions(fresh) !== revisions(document)) && !reviewing && location.reload()), 300);
      return;
    }
    const current = editor;
    if (!current) return;
    if (data?.files?.length === 0) {
      if (Date.now() - outsideEditAt < 10_000) scheduleRefresh();
      return;
    }
    const mine = current.files();
    if (data?.files && !data.files.some((file) => mine.includes(file))) {
      outsideEditAt = Date.now();
      return;
    }
    const revs = data?.revs;
    if (data?.files?.length && revs) {
      const relevant = data.files.filter((file) => mine.includes(file));
      if (relevant.every((file) => revs[file] && revs[file] === current.revision(file))) return;
      awaited = { ...awaited, ...Object.fromEntries(relevant.map((file) => [file, revs[file]])) };
      clearTimeout(revisionTimer);
      checkRevisions();
      return;
    }
    if (!own) scheduleReload(0);
  });

  if (stored) void setReviewing(true);
}

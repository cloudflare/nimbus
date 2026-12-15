import type { ReviewShortcut } from "./shortcut.js";

type Post = (action: string, body?: Record<string, unknown>) => Promise<Record<string, unknown> & { status: string }>;

type Editor = {
  destroy(): void;
  flush(): Promise<void>;
  reload(html: string, since?: number): Promise<boolean>;
  edits(): number;
  busy(): boolean;
  files(): number[];
  headings(): string[];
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
  }): Promise<Editor>;
};

export function reviewClient(
  token: string,
  hot: { on(event: string, listener: (data?: { files?: number[] }) => void): void } | undefined,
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
  const stored = (() => {
    try {
      return sessionStorage.getItem(STORAGE) === "on";
    } catch {
      return false;
    }
  })();
  const remember = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(STORAGE, "on");
      else sessionStorage.removeItem(STORAGE);
    } catch {}
  };

  let editor: Editor | null = null;
  let reviewing = false;
  let leaving = false;
  let ownWriteAt = 0;

  const post: Post = async (action, body = {}) => {
    const payload = JSON.stringify({ ...body, token });
    try {
      const response = await fetch(`/_nimbus/review/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
        keepalive: leaving && payload.length < 60_000,
        signal: AbortSignal.timeout(15_000),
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

  const OWN_UI = ".nbr-pill, .nbr-toast, .nbr-toolbar2, .nbr-menu2, .nbr-table-add, astro-dev-toolbar";
  const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
  const signature = (element: Element) =>
    [
      flat(element.textContent),
      ...[...element.querySelectorAll("[href], [value], [data-nb-slug]")].map(
        (node) => `${node.getAttribute("href") ?? ""}#${node.getAttribute("value") ?? ""}#${node.getAttribute("data-nb-slug") ?? ""}`,
      ),
      element.getAttribute("href") ?? "",
    ].join("\u0000");
  const served = (element: Element) => [...element.children].filter((child) => !child.matches(OWN_UI) && child.tagName !== "SCRIPT");
  const sameTags = (a: Element[], b: Element[]) => a.length === b.length && a.every((child, index) => child.tagName === b[index]!.tagName);

  function morphOutside(live: Element, before: Element, after: Element, editorRoot: Element): boolean {
    if (live === editorRoot || live.matches(OWN_UI)) return false;
    if (live.contains(editorRoot)) {
      const liveChildren = served(live);
      const beforeChildren = served(before);
      const afterChildren = served(after);
      if (!sameTags(liveChildren, beforeChildren) || !sameTags(beforeChildren, afterChildren)) return false;
      let changed = false;
      liveChildren.forEach((child, index) => {
        if (morphOutside(child, beforeChildren[index]!, afterChildren[index]!, editorRoot)) changed = true;
      });
      return changed;
    }
    if (signature(before) === signature(after)) return false;
    live.replaceWith(document.importNode(after, true));
    return true;
  }

  let lastRender: Document | null = null;
  const fetchRender = async () => {
    const html = await fetch(location.href, { cache: "no-store" })
      .then((response) => response.text())
      .catch(() => "");
    return html ? new DOMParser().parseFromString(html, "text/html") : null;
  };

  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refreshDerived(), 500);
  };
  const remountComponents = () => document.dispatchEvent(new Event("nimbus:remount"));

  const rebindHeadingLinks = (editorRoot: Element) => {
    const ids = new Set([...editorRoot.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]")].map((heading) => heading.id));
    const regions = new Set<Element>();
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      if (editorRoot.contains(link) || link.closest(OWN_UI) || !ids.has(decodeURIComponent(link.hash.slice(1)))) continue;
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
    const wanted = current.headings();
    for (let attempt = 0; attempt < 40; attempt++) {
      if (editor !== current || current.busy()) return;
      const fresh = await fetchRender();
      const freshRoot = fresh && contentRoot(fresh);
      if (!fresh || !freshRoot) return;
      const headings = [...freshRoot.querySelectorAll("h1[data-nbr], h2[data-nbr], h3[data-nbr], h4[data-nbr], h5[data-nbr], h6[data-nbr]")];
      const texts = headings.map((heading) =>
        flat(
          [...heading.childNodes]
            .filter((node) => !(node instanceof Element && node.matches(".heading-anchor")))
            .map((node) => node.textContent)
            .join(""),
        ),
      );
      if (texts.join("\u0000") !== wanted.join("\u0000")) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      if (editor !== current || current.busy()) return;
      current.syncHeadingIds(headings.map((heading) => heading.id || null));
      if (document.activeElement?.hasAttribute("data-nbr-prop")) {
        document.addEventListener("focusout", scheduleRefresh, { once: true });
        return;
      }
      const before = lastRender;
      lastRender = fresh;
      if (before && morphOutside(document.body, before.body, fresh.body, current.root())) {
        remountComponents();
        await current.attachProps();
      }
      return;
    }
  }

  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleReload = (delay: number, attempts = 40) => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void reloadWhenIdle(attempts), delay);
  };

  async function reloadWhenIdle(attempts: number) {
    const current = editor;
    if (!current) return;
    if (current.busy()) return scheduleReload(1000, attempts);
    const since = current.edits();
    const html = await fetch(location.href, { cache: "no-store" })
      .then((response) => response.text())
      .catch(() => "");
    if (editor !== current) return;
    const done = await current.reload(html, since);
    if (editor !== current) return;
    if (done) rebindHeadingLinks(current.root());
    else if (since !== current.edits()) scheduleReload(1000);
    else if (attempts > 1) scheduleReload(1000, attempts - 1);
  }

  let mounting: Promise<boolean> | null = null;
  const mountEditor = (): Promise<boolean> =>
    (mounting ??= (async () => {
      try {
        if (editor) return true;
        const root = contentRoot(document) as HTMLElement | null;
        if (!root) return false;
        const module = await loadEditor();
        lastRender = await fetchRender();
        editor = await module.startEditor({ root, post, toast, onSaved: scheduleRefresh, onMerged: () => scheduleReload(1000) });
        rebindHeadingLinks(editor.root());
        remountComponents();
        return true;
      } finally {
        mounting = null;
      }
    })());

  const show = (on: boolean) => {
    reviewing = on;
    remember(on);
    pill.classList.toggle("nbr-on", on);
    pill.setAttribute("aria-pressed", String(on));
    label.textContent = on ? "Reviewing" : "Review";
  };

  const setReviewing = async (on: boolean) => {
    if (!on) {
      const current = editor;
      editor = null;
      remember(false);
      if (current) {
        await current.flush();
        current.destroy();
        location.reload();
      } else show(false);
      return;
    }
    const result = await post("activate");
    if (result.status !== "ok") {
      toast("Review mode isn't available on this server.");
      return;
    }
    if (result.activated) {
      remember(true);
      toast("Preparing review mode…", true);
      setTimeout(() => location.reload(), 400);
      return;
    }
    if (!(await mountEditor())) {
      toast("There's nothing on this page to review.");
      return;
    }
    show(true);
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
        event.stopPropagation();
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
    if (reviewing && !editor) void mountEditor();
  });

  window.addEventListener("pagehide", () => {
    if (!editor?.busy()) return;
    leaving = true;
    void editor.flush();
  });

  hot?.on(contentChanged, (data) => {
    if (!reviewing) {
      location.reload();
      return;
    }
    const current = editor;
    if (!current || Date.now() - ownWriteAt < 2500) return;
    const mine = current.files();
    if (data?.files && !data.files.some((file) => mine.includes(file))) return;
    scheduleReload(0);
  });

  if (stored) void setReviewing(true);
}

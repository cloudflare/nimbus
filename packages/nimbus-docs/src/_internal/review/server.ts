import { randomBytes } from "node:crypto";
import { realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { invalidateDevModules, type DevServerGraphs } from "../dev-invalidation.js";
import type { ApplyOp } from "./apply.js";
import { parseLike, type MdastNode } from "./lookup.js";
import { setReviewHooks } from "./hooks.js";
import { stampPlugin } from "./stamp.js";
import { configureReview, recordAdmonitions, rememberText, reviewFileById, reviewState, withPreparationScope } from "./state.js";

export const REVIEW_TOKEN = randomBytes(16).toString("hex");

export function installReviewHooks(enabled: boolean): void {
  if (!enabled) {
    reviewState().active = false;
    setReviewHooks(undefined);
    return;
  }
  setReviewHooks({
    active: () => reviewState().active,
    stamp: stampPlugin,
    recordAdmonitions,
    scope: withPreparationScope,
  });
}

type Payload = { type: string };
type Channel = { send(payload: Payload | string, ...rest: unknown[]): void };

interface DevServer extends DevServerGraphs {
  middlewares: { use(handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void): void };
  environments: Record<string, { moduleGraph: DevServerGraphs["moduleGraph"]; hot: { send(payload: { type: "full-reload" }): void } }>;
  httpServer?: { address(): unknown } | null;
  ws?: Channel;
  watcher?: { on(event: string, listener: (file: string) => void): void };
}

export const CONTENT_CHANGED = "nimbus-review:content-changed";

export function scriptValue(value: unknown): string {
  return JSON.stringify(value).replace(/[<>\/\u{2028}\u{2029}]/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

const STYLESHEET = /\.(css|scss|sass|less|styl|stylus|pcss|postcss)($|\?)/;

const inserts = new Map<string, { file: number; before: string; after: string }>();
const undone = new Map<string, { file: number; before: string; after: string }>();

const journalOf = (file: number) => [...inserts].filter(([, entry]) => entry.file === file);

const firstChange = (before: string, after: string) => {
  let at = 0;
  while (at < before.length && at < after.length && before[at] === after[at]) at++;
  return at;
};

export function journal(file: number, before: string, after: string, rewind: boolean | string = false): { undo?: string; dropped?: string[]; redo?: string } {
  if (rewind) {
    const entries = journalOf(file);
    let at = entries.length - 1;
    while (at >= 0 && entries[at]![1].before !== after) at--;
    if (at >= 0) {
      const dropped = entries.slice(at).map(([id]) => id);
      for (const id of dropped) inserts.delete(id);
      const redo = randomBytes(8).toString("hex");
      undone.set(redo, { file, before: after, after: before });
      if (undone.size > 200) undone.delete(undone.keys().next().value!);
      return { dropped, redo };
    }
    const top = entries.at(-1);
    if (top && top[0] === rewind && top[1].after === before) {
      top[1].after = after;
      return {};
    }
  }
  const undo = randomBytes(8).toString("hex");
  inserts.set(undo, { file, before, after });
  if (inserts.size > 200) inserts.delete(inserts.keys().next().value!);
  return { undo };
}

export function joinJournal(file: number, text: string): { before: string; dropped?: string[] } {
  const top = journalOf(file).at(-1);
  if (!top || top[1].after !== text) return { before: text };
  inserts.delete(top[0]);
  return { before: top[1].before, dropped: [top[0]] };
}

let contentChangedAt = 0;
const changedFiles = new Set<number>();
const absorbing = () => Date.now() - contentChangedAt < 60_000;

function softContentReloads(server: DevServer, root: string): void {
  const generated = (file: string) => path.relative(root, file).split(path.sep).some((part) => part.startsWith(".") && part !== "..");
  for (const event of ["change", "add", "unlink"])
    server.watcher?.on(event, (file) => {
      if (!/\.mdx?$/.test(file) || !reviewState().loaded(file)) {
        if (!generated(file)) contentChangedAt = 0;
        return;
      }
      contentChangedAt = Date.now();
      let real = file;
      try {
        real = realpathSync(file);
      } catch {}
      const id = reviewState().ids.get(real) ?? reviewState().ids.get(file);
      if (id !== undefined) changedFiles.add(id);
    });
  const channels = [server.ws, server.environments?.client?.hot as Channel | undefined].filter(Boolean) as Channel[];
  for (const channel of new Set(channels)) {
    const send = channel.send.bind(channel);
    let pending: ReturnType<typeof setTimeout> | undefined;
    channel.send = (payload: Payload | string, ...rest: unknown[]) => {
      const type = typeof payload === "string" ? payload : payload?.type;
      const updates = typeof payload === "object" ? (payload as { updates?: { type: string; path?: string }[] }).updates : undefined;
      const cssOnly = type === "update" && Boolean(updates?.length) && updates!.every((update) => update.type === "css-update");
      const styles = type === "update" && Boolean(updates?.length) && updates!.every((update) => STYLESHEET.test(update.path ?? ""));
      if (reviewState().active && (type === "full-reload" || (styles && !cssOnly)) && absorbing()) {
        clearTimeout(pending);
        pending = setTimeout(() => {
          const files = [...changedFiles];
          changedFiles.clear();
          const revs = Object.fromEntries(files.map((id) => [id, reviewFileById(id)?.rev ?? null]));
          send({ type: "custom", event: CONTENT_CHANGED, data: { files, revs } } as Payload);
        }, 150);
        return;
      }
      send(payload, ...rest);
    };
  }
}

function loopback(server: DevServer): boolean {
  const address = server.httpServer?.address() as { address?: string } | null | undefined;
  const host = address?.address;
  return !host || host === "127.0.0.1" || host === "::1" || host === "::ffff:127.0.0.1" || host === "localhost";
}

export function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = "";
    let full = false;
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      if (full) return;
      data += chunk;
      if (data.length <= 2_000_000) return;
      full = true;
      data = "";
      reject(new Error("too large"));
    });
    req.on("end", () => {
      if (full) return;
      try {
        resolve(JSON.parse(data || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
    req.on("close", () => reject(new Error("closed")));
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function writeSource(file: string, text: string): void {
  contentChangedAt = Date.now();
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.nimbus-review-${process.pid}-${randomBytes(4).toString("hex")}`);
  try {
    writeFileSync(temporary, text, { flag: "wx", mode: statSync(file).mode & 0o777 });
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function registerReviewServer(server: DevServer, root: string, loaded: (file: string) => boolean, rerender?: () => Promise<void>): void {
  configureReview(root, loaded);
  (server.httpServer as { on?(event: string, listener: () => void): void } | null | undefined)?.on?.("close", () => {
    reviewState().active = false;
  });
  softContentReloads(server, root);
  let writes: Promise<unknown> = Promise.resolve();
  let activating: Promise<void> | null = null;
  const WRITES = new Set(["component", "revert", "redo", "prop", "apply"]);
  server.middlewares.use((req, res, next) => {
    if (!req.url?.startsWith("/_nimbus/review/")) return next();
    const action = req.url.slice("/_nimbus/review/".length).split("?")[0]!;
    if (req.method !== "POST") return send(res, 405, { status: "method" });
    if (!loopback(server)) return send(res, 403, { status: "network" });
    const origin = req.headers.origin;
    if (!origin || !req.headers.host || URL.parse(origin)?.host !== req.headers.host) return send(res, 403, { status: "origin" });
    const body = readBody(req);
    body.catch(() => {});
    const run = () =>
      handle(req, res, body).catch(() => {
        if (!res.headersSent) send(res, 500, { status: "error" });
      });
    if (!WRITES.has(action)) return void run();
    writes = writes.then(run, run);
  });

  async function handle(req: IncomingMessage, res: ServerResponse, pending: Promise<Record<string, unknown>>) {
    if (!req.url) return send(res, 404, { status: "unknown" });
    let body: Record<string, unknown>;
    try {
      body = await pending;
    } catch {
      return send(res, 400, { status: "body" });
    }
    if (body.token !== REVIEW_TOKEN) return send(res, 403, { status: "token" });
    const action = req.url.slice("/_nimbus/review/".length).split("?")[0];

    if (action === "activate") {
      if (activating) {
        await activating;
        return send(res, 200, { status: "ok", activated: true });
      }
      const activated = !reviewState().active;
      if (activated) {
        reviewState().active = true;
        activating = (async () => {
          await rerender?.().catch(() => {});
          const content = new Set<string>();
          for (const graph of [server.moduleGraph, ...Object.values(server.environments ?? {}).map((environment) => environment.moduleGraph)])
            for (const id of graph.idToModuleMap?.keys() ?? []) if (/\.mdx?($|\?)/.test(id)) content.add(id);
          invalidateDevModules(server, content);
          for (const [name, environment] of Object.entries(server.environments ?? {})) {
            if (name !== "client") environment.hot.send({ type: "full-reload" });
          }
        })().finally(() => {
          activating = null;
        });
        await activating;
      }
      return send(res, 200, { status: "ok", activated });
    }

    if (action === "markdown") {
      const { markdownToHtml } = await import("satteri");
      const rendered = markdownToHtml(String(body.text ?? ""), { features: { gfm: true } }) as unknown as { html: string };
      return send(res, 200, { status: "ok", html: rendered.html });
    }

    if (action === "units") {
      const files = ((body.files as number[] | undefined) ?? []).map(Number);
      const code: { file: number; start: number; end: number; lang: string | null; meta: string | null; value: string }[] = [];
      const revs: Record<number, string> = {};
      for (const id of files) {
        const file = reviewFileById(id);
        if (file) revs[id] = file.rev;
        const tree = file && parseLike(file, file.text);
        if (!tree) continue;
        const walk = (node: MdastNode) => {
          if (node.type === "code" && node.position)
            code.push({
              file: id,
              start: node.position.start.offset!,
              end: node.position.end.offset!,
              lang: node.lang ?? null,
              meta: ((node as { meta?: string | null }).meta ?? null) as string | null,
              value: node.value ?? "",
            });
          node.children?.forEach(walk);
        };
        walk(tree);
      }
      return send(res, 200, { status: "ok", code, revs });
    }

    if (action === "components") {
      const file = reviewFileById(Number(body.file));
      if (!file || !file.path.endsWith(".mdx")) return send(res, 200, { status: "ok", components: [] });
      const { COMPONENTS, INSERTABLE } = await import("./registry.js");
      const { parseComponentsRegistry } = await import("../parse-components-registry.js");
      const installed = new Set((await parseComponentsRegistry(path.join(root, "src", "components.ts"))) ?? []);
      const components = INSERTABLE.filter((name) => installed.has(name) && (!COMPONENTS[name]!.item || installed.has(COMPONENTS[name]!.item!))).map((name) => ({
        name,
        label: COMPONENTS[name]!.label,
        glyph: COMPONENTS[name]!.glyph,
        keywords: COMPONENTS[name]!.keywords,
        placeholder: COMPONENTS[name]!.placeholder ?? null,
      }));
      return send(res, 200, { status: "ok", components });
    }

    if (action === "itemOf") {
      const file = reviewFileById(Number(body.file));
      if (!file) return send(res, 200, { status: "ok", item: null });
      const { itemOf } = await import("./structure.js");
      const { COMPONENTS } = await import("./registry.js");
      const found = itemOf(file, Number(body.start), Number(body.end));
      const entry = found ? COMPONENTS[found.item] : undefined;
      return send(res, 200, { status: "ok", item: found, placeholder: entry?.placeholder ?? null, title: entry?.template?.match(/^<\w+ \w+="([^"]*)"/)?.[1] ?? null });
    }

    if (action === "component") {
      const { insertComponent, insertItem, moveBlock, removeComponent } = await import("./structure.js");
      const file = reviewFileById(Number(body.file));
      if (!file) return send(res, 404, { status: "unknown" });
      const anchor = body.anchor as { start: number; end: number; side?: string; skip?: number } | null | undefined;
      const count = (value: unknown) => Math.max(0, Math.floor(Number(value ?? 0)));
      const ref = (value: unknown) => {
        const given = (value ?? {}) as Record<string, unknown>;
        return {
          start: Number(given.start),
          end: Number(given.end),
          inner: given.inner === true,
          ...(given.side === "before" || given.side === "after" ? { side: given.side as "before" | "after", skip: count(given.skip) } : {}),
        };
      };
      if (body.op === "move" && body.rev !== file.rev) return send(res, 409, { status: "stale" });
      const result =
        body.op === "move"
          ? moveBlock(file, ref(body.block), ref(body.beside), body.side === "before" ? "before" : "after")
          : body.op === "remove"
          ? removeComponent(file, {
              start: Number(body.start),
              end: Number(body.end),
              ...(body.within === "item" || body.within === "component"
                ? { within: body.within, up: count(body.up) }
                : { side: body.side === "before" ? ("before" as const) : ("after" as const), skip: count(body.skip) }),
            })
          : body.op === "item"
          ? insertItem(file, Number(body.start), Number(body.end))
          : insertComponent(
              file,
              String(body.name ?? ""),
              anchor
                ? { start: Number(anchor.start), end: Number(anchor.end), side: anchor.side === "before" ? "before" : "after", skip: Math.max(0, Math.floor(Number(anchor.skip ?? 0))) }
                : null,
            );
      if (result.status !== "saved") return send(res, 409, result);
      writeSource(file.path, result.text);
      const joined = body.joins === true ? joinJournal(file.id, file.text) : { before: file.text };
      return send(res, 200, { status: "saved", dropped: joined.dropped, ...journal(file.id, joined.before, result.text), anchor: result.anchor, added: result.added, sibling: result.sibling, map: result.map, rev: rememberText(result.text) });
    }

    if (action === "revert") {
      const entry = inserts.get(String(body.undo ?? ""));
      const file = entry && reviewFileById(entry.file);
      if (!entry || !file) return send(res, 404, { status: "unknown" });
      if (file.text !== entry.after) return send(res, 409, { status: "stale" });
      writeSource(file.path, entry.before);
      inserts.delete(String(body.undo));
      const redo = randomBytes(8).toString("hex");
      undone.set(redo, entry);
      if (undone.size > 200) undone.delete(undone.keys().next().value!);
      return send(res, 200, { status: "saved", redo, file: entry.file, at: firstChange(entry.before, entry.after) });
    }

    if (action === "redo") {
      const entry = undone.get(String(body.redo ?? ""));
      const file = entry && reviewFileById(entry.file);
      if (!entry || !file) return send(res, 404, { status: "unknown" });
      if (file.text !== entry.before) return send(res, 409, { status: "stale" });
      writeSource(file.path, entry.after);
      undone.delete(String(body.redo));
      return send(res, 200, { status: "saved", ...journal(entry.file, entry.before, entry.after), file: entry.file, at: firstChange(entry.before, entry.after) });
    }

    if (action === "props") {
      const { propsFor } = await import("./props.js");
      const { ITEM_PARENTS } = await import("./registry.js");
      const entries = ((body.files as number[] | undefined) ?? []).flatMap((id) => {
        const file = reviewFileById(Number(id));
        return file ? propsFor(file).map((entry) => ({ ...entry, item: Boolean(entry.component && ITEM_PARENTS[entry.component]) })) : [];
      });
      return send(res, 200, { status: "ok", entries });
    }

    if (action === "prop") {
      const { writeProp } = await import("./props.js");
      const file = reviewFileById(Number(body.file));
      if (!file) return send(res, 404, { status: "unknown" });
      const result = writeProp(file, {
        kind: body.kind === "frontmatter" || body.kind === "text" ? body.kind : "attribute",
        name: String(body.name ?? ""),
        start: Number(body.start),
        end: Number(body.end),
        expected: String(body.expected ?? ""),
        value: String(body.value ?? ""),
      });
      if (result.status !== "saved") return send(res, 409, result);
      const changed = result.text !== file.text;
      if (changed) writeSource(file.path, result.text);
      const { text: _text, ...rest } = result;
      void _text;
      return send(res, 200, { ...rest, ...(changed ? journal(file.id, file.text, result.text, body.rewind === true) : {}), prior: file.rev, rev: rememberText(result.text) });
    }

    if (action === "apply") {
      const { applyOps } = await import("./apply.js");
      const result = applyOps(Number(body.file), (body.ops as ApplyOp[]) ?? [], typeof body.rev === "string" ? body.rev : undefined);
      if (result.status !== "saved") return send(res, 409, result);
      const current = reviewFileById(Number(body.file))?.text;
      if (result.text !== current) writeSource(result.path, result.text);
      const noted = current === undefined || result.text === current ? {} : journal(Number(body.file), current, result.text, typeof body.rewind === "string" || body.rewind === true ? body.rewind : false);
      return send(res, 200, { status: "saved", ...noted, ops: result.ops, outside: result.outside, partial: result.partial, rev: rememberText(result.text) });
    }

    return send(res, 404, { status: "unknown" });
  }
}

/**
 * Another site's page record, made safe to render here. Its HTML is never
 * used: descriptions are rendered again from their Markdown, through the same
 * sanitizing renderer as a local spec's, and code is highlighted again from its
 * source. Any other HTML is dropped. A link that isn't http(s), a path or a
 * fragment becomes "#", and so do such links inside a description's Markdown,
 * which this site's Markdown outputs carry as is; its raw HTML becomes text.
 * Values from the spec's own JSON (examples, defaults, enums) are data, and
 * are kept as they are; an example that is a view, with its code, is not.
 */

import { renderMarkdown } from "../../markdown/render.js";
import type { ApiCodeSampleView, ApiExampleView } from "./api-view-types.js";

const DATA = new Set(["value", "example", "default", "enum"]);
const LINK_KEY = /(?:^href|Href|^url|Url)$/;

function safeLink(value: unknown): string {
  if (typeof value !== "string" || /[\u0000- \u007f\\]/.test(value)) return "#";
  return /^(?:https?:\/\/|\/(?!\/)|#)/i.test(value) ? value : "#";
}

function safeMarkdown(markdown: string): string {
  return markdown
    .replace(/</g, "&lt;")
    .replace(/\]\(\s*<?([^)\s>]*)>?/g, (_, href: string) => `](${safeLink(href)}`)
    .replace(/^(\s*\[[^\]]+\]:\s*)(\S+)/gm, (_, label: string, href: string) => `${label}${safeLink(href)}`);
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function trustRemoteRecord(value: unknown): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(trustRemoteRecord));
  if (!record(value)) return value;
  const out: Record<string, unknown> = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (DATA.has(key) && !(key === "example" && record(item) && "mediaType" in item)) out[key] = item;
    else if (key.endsWith("Html")) continue;
    else if (LINK_KEY.test(key)) out[key] = safeLink(item);
    else if ((key === "description" || key === "bodyDescription") && typeof item === "string") out[key] = safeMarkdown(item);
    else out[key] = await trustRemoteRecord(item);
  }
  if (typeof value.descriptionHtml === "string" && typeof out.description === "string") {
    out.descriptionHtml = renderMarkdown(out.description);
  }
  if (typeof value.bodyDescriptionHtml === "string" && typeof out.bodyDescription === "string") {
    out.bodyDescriptionHtml = renderMarkdown(out.bodyDescription);
  }
  if (typeof value.highlightedHtml === "string") {
    const { prepareExample, prepareSample } = await import("../api-loader.js");
    if (typeof out.source === "string" && typeof out.lang === "string") {
      return prepareSample(out as unknown as ApiCodeSampleView);
    }
    if (typeof out.mediaType === "string" && "value" in out) {
      return prepareExample(out as unknown as ApiExampleView);
    }
  }
  return out;
}

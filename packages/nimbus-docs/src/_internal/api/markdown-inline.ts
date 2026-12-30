import { withBase } from "../url.js";

export function inlineCode(value: string): string {
  // Inline code is single-line by nature; a newline would let the block parser
  // split the span and read a `#` on the next line as a heading. Other
  // whitespace is significant (regex patterns) and preserved.
  const flat = value.replace(/[\r\n]+/g, " ");
  const longest = (flat.match(/`+/g) ?? []).reduce((m, r) => Math.max(m, r.length), 0);
  const fence = "`".repeat(longest + 1);
  // CommonMark strips one space from each end of a span that starts and ends
  // with one (and isn't all spaces), so such a value gets another on each side.
  const spaced = flat.startsWith(" ") && flat.endsWith(" ") && /[^ ]/.test(flat);
  const pad = flat.startsWith("`") || flat.endsWith("`") || spaced ? " " : "";
  return `${fence}${pad}${flat}${pad}${fence}`;
}

/** Collapse to one line — for prose spliced mid-line, where a newline would
 * escape to column 0 and a heading (or thematic break) could form. */
export function inlineText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Link targets carry raw spec name segments (`tags/…`, `schemas/…`). Strip
 * newlines (a break would drop the tail to column 0) and percent-encode the
 * parens that would otherwise close the link early. */
export function safeHref(href: string): string {
  // A bare link destination admits no space/tab/control char. Strip CR/LF (the
  // heading-forge vector — a break would drop the tail to column 0), then
  // percent-encode every remaining control char + space (covers tab), and the
  // parens/backtick that would otherwise close the link early or open a span.
  return href
    .replace(/[\r\n]+/g, "")
    .replace(/[\u0000-\u0020]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`)
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/`/g, "%60");
}

export function link(label: string, href: string, base?: string): string {
  // Escape backslash first-class (a trailing `\` would escape the closing `]`),
  // brackets (break the label span), and backticks (an odd count opens a code
  // span whose precedence swallows the trailing `](href)`).
  const target = base ? withBase(href, base) : href;
  return `[${inlineText(label).replace(/[\\`[\]<]/g, "\\$&")}](${safeHref(target)})`;
}

/** Spec text spliced into a line as literal text: `array<string>` would
 *  otherwise read `<string>` as an HTML tag and drop it, so Markdown's inline
 *  punctuation is escaped. */
export function plainText(text: string): string {
  return inlineText(text).replace(/[\\<>[\]*_`#~&]/g, "\\$&");
}

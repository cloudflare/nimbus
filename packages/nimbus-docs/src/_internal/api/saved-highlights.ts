/**
 * A highlight without its code: the class of the block, then for each line the
 * length and class of every token. Classes are numbered from 1; 0 is none.
 *
 * The code itself comes from the highlight's key and the markup from here, so a
 * saved file can only ever colour code, whoever wrote it.
 */
export type PackedHighlight = [block: number, lines: number[][]];

const LINE = '<span class="line">';
const TOKEN = /<span(?: class="([^"]*)")?>([^<]*)<\/span>/g;

const escape = (text: string) => text.replaceAll("&", "&#x26;").replaceAll("<", "&#x3C;");
const unescape = (text: string) => text.replaceAll("&#x3C;", "<").replaceAll("&#x26;", "&");

/** Null when `html` isn't what `unpackHighlight` would write back. */
export function packHighlight(key: string, html: string, classes: readonly string[]): PackedHighlight | null {
  const number = (name: string | undefined) => (name ? classes.indexOf(name) + 1 : 0);
  const block = number(/nb-shiki-[a-z0-9]+/.exec(html)?.[0]);
  const lines = html.split("\n").map((line) =>
    [...line.slice(line.indexOf(LINE) + LINE.length).matchAll(TOKEN)].flatMap(([, name, text]) => [
      unescape(text!).length,
      number(name),
    ]),
  );
  try {
    return unpackHighlight(key, [block, lines], classes) === html ? [block, lines] : null;
  } catch {
    return null;
  }
}

export function unpackHighlight(key: string, [block, lines]: PackedHighlight, classes: readonly string[]): string {
  const split = key.indexOf("\0");
  const lang = key.slice(0, split);
  const code = key.slice(split + 1).split(/\r?\n/);
  const name = (number: number) => {
    const found = classes[number - 1];
    if (!found) throw new Error("Unknown token class");
    return found;
  };
  if (lines.length !== code.length) throw new Error("Lines don't match the code");
  const body = lines.map((tokens, index) => {
    const line = code[index]!;
    let html = LINE;
    let at = 0;
    for (let i = 0; i < tokens.length; i += 2) {
      const end = at + tokens[i]!;
      if (!(end >= at)) throw new Error("Tokens don't match the code");
      html += `<span${tokens[i + 1] ? ` class="${name(tokens[i + 1]!)}"` : ""}>${escape(line.slice(at, end))}</span>`;
      at = end;
    }
    if (at !== line.length) throw new Error("Tokens don't match the code");
    return `${html}</span>`;
  });
  return `<figure class="nb-code-figure" data-nb-lang="${lang}"><pre class="shiki shiki-themes github-light github-dark ${name(block)} astro-code" tabindex="0" data-nb-lang="${lang}"><code>${body.join("\n")}</code></pre></figure>`;
}

// From astro packages/internal-helpers/src/frontmatter.ts (MIT).
const FRONTMATTER = /(?:^\ufeff?|^\s*\n)(?:---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;

export function frontmatterSpan(text: string): { start: number; end: number } | undefined {
  const match = FRONTMATTER.exec(text);
  if (!match) return undefined;
  const delimiter = text.slice(match.index).trimStart().replace(/^\ufeff/, "").slice(0, 3);
  const block = `${delimiter}${match[1]}${delimiter}`;
  const start = text.indexOf(block);
  return start === -1 ? undefined : { start, end: start + block.length };
}

export function blankFrontmatter(text: string): string {
  const span = frontmatterSpan(text);
  if (!span) return text;
  return text.slice(0, span.start) + text.slice(span.start, span.end).replace(/[^\r\n]/g, " ") + text.slice(span.end);
}

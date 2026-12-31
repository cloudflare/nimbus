import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import githubDark from "shiki/themes/github-dark.mjs";
import githubLight from "shiki/themes/github-light.mjs";
import { defaultCodeTransformers } from "../code-transformers.js";
import { NIMBUS_DEFAULT_SHIKI_THEMES } from "../code-style-registry.js";

const GRAMMARS = {
  bash: () => import("shiki/langs/bash.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
};

let highlighter: Promise<HighlighterCore> | undefined;

export async function highlightCode(source: string, lang: string): Promise<string> {
  highlighter ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [githubLight, githubDark],
  });
  const shiki = await highlighter;
  const known = Object.hasOwn(GRAMMARS, lang);
  if (known && !shiki.getLoadedLanguages().includes(lang)) {
    await shiki.loadLanguage(GRAMMARS[lang as keyof typeof GRAMMARS]);
  }
  return shiki.codeToHtml(source, {
    lang: known ? lang : "text",
    themes: NIMBUS_DEFAULT_SHIKI_THEMES,
    defaultColor: false,
    transformers: defaultCodeTransformers(),
  });
}

import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import json from "shiki/langs/json.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import githubLight from "shiki/themes/github-light.mjs";
import { defaultCodeTransformers } from "../code-transformers.js";
import { NIMBUS_DEFAULT_SHIKI_THEMES } from "../code-style-registry.js";

let highlighter: Promise<HighlighterCore> | undefined;

export async function highlightJson(source: string): Promise<string> {
  highlighter ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    langs: [json],
    themes: [githubLight, githubDark],
  });
  return (await highlighter).codeToHtml(source, {
    lang: "json",
    themes: NIMBUS_DEFAULT_SHIKI_THEMES,
    defaultColor: false,
    transformers: defaultCodeTransformers({ classTokens: true }),
  });
}

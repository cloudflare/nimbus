import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import json from "shiki/langs/json.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import githubLight from "shiki/themes/github-light.mjs";
import { defaultCodeTransformers } from "../code-transformers.js";
import { NIMBUS_DEFAULT_SHIKI_THEMES } from "../code-style-registry.js";

// JSON alone, on the JavaScript regex engine: no WebAssembly to start, and no
// other grammar or theme in the bundle.
let highlighter: Promise<HighlighterCore> | undefined;

/** JSON highlighted as the API reference highlights its examples, so a part
 *  of one looks the same as the whole, and uses the same token classes. */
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

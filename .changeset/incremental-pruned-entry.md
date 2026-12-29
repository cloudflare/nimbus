---
"@cloudflare/nimbus-docs": patch
---

- Incremental builds on Astro 7.5.3 and later no longer fail with `failed to render prose entry` when a page whose own MDX is unchanged has to render again. Astro's pruned-entry error now reaches Astro unwrapped, so it builds again with all of the content.

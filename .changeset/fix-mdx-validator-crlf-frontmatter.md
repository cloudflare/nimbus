---
"@cloudflare/nimbus-docs": patch
---

Reuse Astro's frontmatter matcher (`blankFrontmatter`) in the MDX component validator so unquoted tags in CRLF (`\r\n`) frontmatter are not reported as unknown components.

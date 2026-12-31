---
"@cloudflare/nimbus-docs": patch
"@cloudflare/create-nimbus-docs": patch
---

- New sites use Astro 7.5.5. Nimbus no longer supports Astro 7.5.3 and 7.5.4, where a build with `experimental.incrementalBuild` can fail on a page you didn't edit. If your site is on either version, update to `astro@7.5.5` or later.
- With Astro 7.5.3 and later, `astro dev` on Linux no longer misses a page added while it runs.

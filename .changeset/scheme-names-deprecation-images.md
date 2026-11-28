---
"@cloudflare/nimbus-docs": patch
---

- API pages carry each security scheme's `x-displayName` and `description`. Markdown names a scheme by its display name with its key beside it, and prints its description as its own block, so its links, lists and code keep working.
- A parameter whose schema is marked `deprecated` shows as deprecated, and Try it's request plan carries the same flag: a `content` schema counts. The parameter's own `deprecated: false` still wins. A parameter or field is deprecated when any `allOf` branch marks it so.
- An image in a description whose source the sanitizer drops (such as `cid:`) shows as its alt text, or as the HTML that was written when it has none, instead of an empty image. An image after a `<source srcset>` in a `<picture>` stays an image.

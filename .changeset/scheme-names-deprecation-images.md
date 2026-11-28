---
"@cloudflare/nimbus-docs": patch
---

- API pages carry each security scheme's `x-displayName` and `description`. Markdown names a scheme by its display name with its key beside it, and prints its description as its own block, its reference links resolved, so links, lists and code in it keep working.
- A parameter whose schema is marked `deprecated` shows as deprecated, and Try it's request plan carries the same flag: a `content` schema counts. The parameter's own `deprecated: false` still wins. A parameter or field is deprecated when any `allOf` branch marks it so.
- An image in a description whose source the sanitizer drops (such as `cid:`) shows as the HTML that was written, or as its alt text when it was written as Markdown, instead of an empty image. An image inside a `<picture>` with a `<source srcset>` stays an image.

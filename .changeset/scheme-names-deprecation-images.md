---
"@cloudflare/nimbus-docs": patch
---

- API pages carry each security scheme's `x-displayName` and `description`. Markdown names a scheme by its display name with its key beside it, and prints its description as its own block, so links and lists in it keep working.
- A parameter whose schema is marked `deprecated` shows as deprecated, on the page and in Try it: a `content` schema counts, and so does any `allOf` branch. The parameter's own `deprecated: false` still wins.
- An image in a description whose source the sanitizer drops (such as `cid:`) shows as the HTML that was written, or as its alt text when it was written as Markdown, instead of an empty image. An image inside a `<picture>` with a source stays an image.

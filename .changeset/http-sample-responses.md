---
"@cloudflare/nimbus-docs": patch
---

Generated TypeScript samples now print the status for empty responses and read plain text without trying to parse it as JSON. Generated cURL samples use `--head` for HEAD requests so a nonzero Content-Length no longer causes a transfer error.

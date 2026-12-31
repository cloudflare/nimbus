---
"@cloudflare/nimbus-docs": patch
---

Generated TypeScript samples use the declared success responses to read JSON or text and print the status for HEAD requests and operations with only empty responses. Generated cURL samples use `--head` for HEAD requests without data so a nonzero Content-Length no longer causes a transfer error.

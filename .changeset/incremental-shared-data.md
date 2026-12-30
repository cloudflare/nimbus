---
"@cloudflare/nimbus-docs": patch
---

Astro's experimental incremental build no longer rebuilds every page when one page's headings change, or when an API in `apiReferences` changes. Only the pages showing the change are rebuilt, except that a changed API link or operation used in a partial rebuilds every page.

If a route sets its own `cacheKey` and shows headings, `api.ref:` links or API components, build the key from `getDocsStaticPaths` or `getCollectionStaticPaths`: `` path.cacheKey && `${path.cacheKey}:${yourDigest}` ``. A key made only from `entry.digest` misses those changes.

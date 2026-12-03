---
"@cloudflare/nimbus-docs": patch
---

Build the Pagefind search index when a site installs cross-spawn 8, which
exports named functions only. Nimbus now depends on cross-spawn 8, which fixes
a Windows command-injection advisory.

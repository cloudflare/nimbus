---
"@cloudflare/nimbus-docs": patch
---

- Resolve `pagefind` via `PATHEXT` on Windows instead of hardcoding `pagefind.cmd`, so sites installed with Bun (`pagefind.exe` only) build the Pagefind search index and missing installations report the install hint instead of `spawn EINVAL`.

---
"@cloudflare/create-nimbus-docs": patch
---

- `astro check` runs again on new sites installed with npm or bun, instead of failing with `convertToTsx is not a function`. If an existing npm or bun site fails this way, remove the starter's `"@emnapi/runtime": "1.11.3"` from its `devDependencies`, delete `node_modules` and the lockfile, and reinstall.

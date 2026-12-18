---
"@cloudflare/nimbus-docs": patch
"@cloudflare/create-nimbus-docs": patch
---

- The API home search shows each result's sidebar section above its title, so pages that share a title read differently. `NavListRow` gains `ancestors`, the labels of the row's sidebar ancestors.

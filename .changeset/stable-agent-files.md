---
"@cloudflare/nimbus-docs": patch
---

Incremental builds reuse unchanged agent files every time. Before, some builds made them all again, depending on the order pages loaded in.

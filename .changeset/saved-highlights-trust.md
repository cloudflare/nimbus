---
"@cloudflare/nimbus-docs": patch
---

- Saved API code highlights keep the code builds use most. A build that reuses a highlight marks it recent, so the 64 MiB limit drops unused code first.
- Saved API code highlights hold only the length and colour of each piece of code, not HTML, so a shared highlights file can't put other markup or styles on a page. The file is about five times smaller.
- A saved highlights file that is damaged, over 64 MiB, or from a different Nimbus version or dependencies now says why it's ignored.

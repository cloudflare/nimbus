---
"@cloudflare/nimbus-docs": patch
---

- Saved API code highlights keep the code builds use most. A build that reuses a highlight marks it recent, so the 64 MiB limit drops unused code first.
- A saved highlights file is checked as it's read. A highlight is used only when it is Shiki's markup around exactly its code, and a style only when it sets Shiki's colours on a token class. Anything else is dropped with a warning and highlighted again, so a shared highlights file can't put other markup or styles on a page.
- A saved highlights file that is damaged, over 64 MiB, or from a different Nimbus version, dependencies or platform now says why it's ignored.

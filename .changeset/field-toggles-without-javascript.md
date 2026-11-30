---
"@cloudflare/nimbus-docs": patch
"@cloudflare/create-nimbus-docs": patch
---

- An API field list's `{ 3 properties }` toggles open and close as soon as the page shows, before its JavaScript loads, and without it.
- Screen readers name each toggle after its field or union option, as in "settings, 3 properties", rather than "3 properties" alone. They reach it after the field's description, and so does Tab.
- Safari's Tab key reaches the toggles.
- In browsers without CSS `anchor-scope` (Chrome before 131, Firefox before 147, Safari before 26), a toggle sits under its field's description instead of at the end of the signature line.

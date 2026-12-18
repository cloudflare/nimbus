---
"@cloudflare/nimbus-docs": patch
---

- API pages and their Markdown list the headers each response declares, under that response. Cite one with `api.ref:<collection>:<operationId>.response.<status>.header.<name>`, or show them all with `<ApiFields coordinate="<collection>:<operationId>.response.<status>.header" />`.
- `ApiFields` fails the build when its coordinate names both a list and a field, such as a body field named `header`, and says how to show the field.
- A parameter or header declared with `content` instead of `schema` shows that content's type and fields, not `unknown`.

---
"@cloudflare/nimbus-docs": minor
"@cloudflare/create-nimbus-docs": patch
---

- Review mode: in `astro dev`, press Alt+E to edit a docs page where it renders, and Nimbus writes the change into its `.md` or `.mdx` source.
- `review: { enabled: false }` in the Nimbus config removes review mode.
- Components on a page that client-side navigation or a re-render removes are released.
- The tabs underline follows its label when the label changes size.

---
"@cloudflare/nimbus-docs": minor
"@cloudflare/create-nimbus-docs": patch
---

- Review mode: in `astro dev`, press ⇧⌘E (Ctrl+Shift+E on Windows and Linux) to edit a docs page where it renders, and Nimbus writes the change into its `.md` or `.mdx` source.
- `review.shortcut` changes the keys, and `review: { enabled: false }` removes review mode.
- Components on a page that client-side navigation or a re-render removes are released.
- The tabs underline follows its label when the label changes size.

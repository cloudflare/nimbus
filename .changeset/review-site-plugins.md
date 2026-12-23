---
"@cloudflare/nimbus-docs": patch
---

- Review mode opens pages built with your own HTML plugins once you mark them with `trustForReview()`. `reviewing()`, `reviewWrapper()` and `reviewDecoration()` let a plugin keep its wrappers and additions on the page while you edit.
- Review mode edits pages that a Vite plugin rewrote before Nimbus; only the rewritten blocks stay locked.
- Review mode turns on with one click on large sites, and says it's preparing while the pages render again.
- Review mode moves blocks on pages with a list that holds a component, and keeps the editor open while a large site reloads its content.
- Review mode moves blocks without waiting for the page to render again.
- Review mode saves edits next to inline code inside a link, bold or italics, and keeps repeated spaces inside inline code.
- Review mode moves a block past a partial's content in one step, without rendering the page again.

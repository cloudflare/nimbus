---
"@cloudflare/nimbus-docs": patch
---

- `ApiFields`, `ApiExample` and `ApiOperations` show operations from an API another Nimbus site publishes, the one `apiReferences` cites.
- API references publish the data their operation pages render from, so other sites can show them. `publishPages: false` keeps it unpublished.

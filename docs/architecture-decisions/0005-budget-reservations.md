# ADR 0005: Reserve liability before forwarding

- **Status:** Accepted
- **Context:** Multiple concurrent requests can each pass a read-then-write remaining-balance check.
- **Decision:** Lock budget rows in the authoritative transactional store, reserve the conservative maximum request liability, then settle reported or estimated usage and release the difference.
- **Consequences:** Admission proves only the liability reservation represented by the applied policy. The current mock does not contact an upstream provider and the implementation is not yet a multi-scope reservation engine.

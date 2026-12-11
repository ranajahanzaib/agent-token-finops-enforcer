# ADR 0006: Retain uncertain provider liability

- **Status:** Accepted
- **Context:** A lost response can leave uncertainty about whether the provider executed a request and charged for it.
- **Decision:** A future live-provider adapter must retain pending liability for ambiguous outcomes until reconciliation or an audited resolution. It must not retry blindly or switch providers after partial streaming.
- **Consequences:** This behavior is a required design constraint, not yet implemented; the local mock has no provider-side liability.

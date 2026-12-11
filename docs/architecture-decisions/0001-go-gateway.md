# ADR 0001: Go gateway

- **Status:** Accepted
- **Context:** Inference admission and proxying need bounded latency, explicit cancellation, and concurrent handling.
- **Decision:** Implement the gateway and synchronous admission path in Go. Keep analytical enrichment out of the request transaction.
- **Consequences:** Provider and budget logic remains in one small runtime service. The current repository only implements a local mock provider; live adapters and streaming remain unbuilt.

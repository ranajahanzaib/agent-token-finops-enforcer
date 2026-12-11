# ADR 0004: Retrospective telemetry cannot enforce

- **Status:** Accepted
- **Context:** OTLP spans arrive after the instrumented provider request has already happened.
- **Decision:** Mark ingested events as monitored and do not imply that ingestion prevented the measured expenditure.
- **Consequences:** Enforcement analytics must join gateway decisions and settlements by correlation identifiers. The receiver currently accepts OTLP/HTTP JSON and protobuf, with optional gzip, and projects GenAI usage spans into DuckDB. It does not yet join that ledger; Collector gRPC forwarding is configured but has not been verified end to end.

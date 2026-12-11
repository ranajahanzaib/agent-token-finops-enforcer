# ADR 0003: DuckDB for retrospective analytics

- **Status:** Accepted
- **Context:** Historical event grouping and reporting do not need to share the gateway's transactional contention.
- **Decision:** Store normalized usage events in DuckDB and query those rows for overview and economics summaries.
- **Consequences:** The analytics process is the only writer in the local stack. High availability, a durable outbox, Parquet archival, and multi-writer orchestration are not implemented yet.

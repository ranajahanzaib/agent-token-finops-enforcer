# ADR 0002: PostgreSQL is the budget authority

- **Status:** Accepted
- **Context:** Concurrent inference requests must not read a stale analytical balance and overspend a shared budget.
- **Decision:** Lock the applicable budget row in PostgreSQL and atomically reserve, record idempotency, settle estimated mock usage, and release unused liability in one transaction.
- **Consequences:** DuckDB is not used in inline admission. The initial implementation has one demo organization and one seeded project budget; scope resolution and hierarchical budgets are future work.

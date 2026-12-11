# TokenGuard

TokenGuard is an early-stage open-source project exploring cost attribution and runtime spending controls for AI applications. This repository provides a local demonstration gateway, telemetry analytics service, and dashboard.

![TokenGuard dashboard overview](./docs/screenshots/overview.png)

*Dashboard overview running locally against the seeded, simulated demo dataset (96 events; costs are estimates, not invoices).*

## Screenshots

### Feature economics

![Feature economics](./docs/screenshots/features.png)

### Agent runs

![Agent runs](./docs/screenshots/agent-runs.png)

### Usage explorer

![Usage explorer](./docs/screenshots/usage-explorer.png)

Sections without persisted backing data (Policies, Enforcement Log, Experiments, Pricing Registry, Reports, Settings, etc.) show an explicit "not connected" state in this release.

## Project scope

The local gateway provides a deterministic mock endpoint and a PostgreSQL-backed project budget check. Analytics accepts OTLP/HTTP JSON and protobuf traces with optional gzip, GenAI normalization, span deduplication, and partial-success responses. The dashboard reports persisted demo telemetry. Activity is simulated, and displayed costs are estimates rather than provider invoices.

The Collector is configured for OTLP/gRPC and HTTP ingress with batched forwarding, but container startup and end-to-end forwarding have not been verified. Live provider adapters, streaming, scoped authentication, and durable settlement delivery are outside this release. The [implementation status](./docs/implementation-status.md) lists the current boundaries.

## Local demonstration

Requires Docker Compose, Make, Go, Python 3 with uv, Node.js, and pnpm for local development. No paid provider credential or external inference service is needed.

```sh
make setup
make dev
```

Open [http://localhost:3000](http://localhost:3000). The dashboard reads persisted synthetic usage events from the analytics API. Analytics seeds a reproducible event set in DuckDB on first startup; PostgreSQL stores the gateway's budget and reservation ledger.

Published service ports bind to `127.0.0.1`. If `POSTGRES_PASSWORD` is not already set, the first `make setup` generates a random PostgreSQL password in a local `.env` file with owner-only permissions; `.env` is ignored by Git. To move the ports, keep the analytics URL and dashboard port aligned:

```sh
DASHBOARD_PORT=3004 ANALYTICS_PORT=8002 GATEWAY_PORT=8082 POSTGRES_PORT=5433 OTEL_GRPC_PORT=4417 OTEL_HTTP_PORT=4418 docker compose up --build
```

Try the local mock inference endpoint:

```sh
curl http://localhost:8080/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'X-TokenGuard-Project: production' \
  -H 'X-TokenGuard-Feature: support-copilot' \
  -H 'Idempotency-Key: local-example-001' \
  -d '{"model":"mock-small","messages":[{"role":"user","content":"Summarize this support request."}],"max_tokens":100}'
```

The mock returns deterministic, explicitly simulated content. In Compose, the PostgreSQL transaction serializes admission against the configured project balance and rejects duplicate idempotency keys. The offline gateway runs without caller authentication and is published only on loopback; it is intended for local evaluation, not deployment.

### Running without Docker

Services can also run natively (the screenshots above were captured this way, on alternate ports). The gateway then runs without PostgreSQL budget admission.

```sh
cd services/analytics && TOKENGUARD_ANALYTICS_DB=/tmp/a.duckdb DASHBOARD_ORIGIN=http://localhost:3100 uv run uvicorn main:app --port 8100
cd apps/dashboard && VITE_ANALYTICS_URL=http://localhost:8100 ./node_modules/.bin/vite --port 3100
cd services/gateway && GATEWAY_ADDR=:8180 DEMO_MODE=true go run .
```

Seeded events are timestamped relative to first startup, and the overview chart covers the last 24 hours. A long-lived local DuckDB file therefore shows an empty chart after a day; delete it (or point `TOKENGUARD_ANALYTICS_DB` at a new path) to reseed.

## Components

| Component                    | Responsibility                                                     | Local endpoint                      |
| ---------------------------- | ------------------------------------------------------------------ | ----------------------------------- |
| React / TypeScript dashboard | Overview, feature economics, recent activity                       | `http://localhost:3000`             |
| Go gateway                   | OpenAI-compatible offline mock and budget admission                | `http://localhost:8080`             |
| FastAPI analytics            | DuckDB-backed usage summary and OTLP/HTTP JSON or protobuf intake  | `http://localhost:8000`             |
| OpenTelemetry Collector      | Configured OTLP/gRPC and OTLP/HTTP ingress with batched forwarding | `localhost:4317` / `localhost:4318` |
| PostgreSQL                   | Authoritative gateway budget and reservation state                 | `localhost:5432`                    |

The dashboard uses persisted usage rows for spend, feature summaries, outcomes, and its hourly chart. The daily demo budget comes from the analytics policy table. In this slice, gateway reservations are not yet reconciled into the analytics store; dashboard demo events and gateway admissions are separate data sources.

The dashboard also includes persisted detail views for features, models, tenants, runs, outcomes, and usage. Budget details identify their analytics-only source. Enforcement and management areas report their current lack of persisted control-plane records instead of presenting retrospective telemetry as enforcement activity.

## Data and cost methodology

- Seeded usage rows are synthetic and marked `usage_source=simulated`.
- `estimated_cost` is a deterministic demo estimate based on the synthetic token counts and demonstration rates. It is not an invoice amount.
- `cost_per_outcome` is total estimated usage cost divided by distinct successful outcome IDs; failed attempt costs remain in the numerator.
- Missing usage prices remain `null`; the system should not treat unknown price as zero.
- Retrospective telemetry is marked monitored and cannot prevent the request that produced it.
- The displayed avoided-cost metric stays at zero until a measured, documented comparison exists.

The receiver accepts OTLP/HTTP JSON and binary protobuf traces, optionally gzip-compressed, and bounds compressed and decompressed request sizes. It merges resource and span attributes, maps current GenAI token attributes and older prompt/completion aliases, preserves instrumentation scope and schema metadata, and deduplicates spans by trace and span ID. Invalid GenAI spans use OTLP partial-success responses. Generic spans without token usage are accepted but omitted from the usage projection. The configured Collector accepts OTLP/gRPC and OTLP/HTTP, batches traces, and forwards protobuf over gzip to analytics. Its queue is in-memory; durable analytical outbox delivery and archive export remain future work. See the [OTLP specification](https://opentelemetry.io/docs/specs/otlp/) for protocol requirements.

## Development

```sh
make setup      # install locked dependencies and create a local database password
make dev        # build and run the local Compose stack
make seed       # verify seeded analytics are available
make test       # Go, Python, and dashboard checks
make lint       # Go vet, Ruff, and TypeScript checks
make build      # compile gateway and dashboard
make reset      # remove local Compose volumes
```

Service endpoints include `GET /health`, `GET /api/v1/analytics/overview`, `POST /api/v1/usage`, and `POST /v1/traces` (OTLP/HTTP JSON or protobuf). API schemas are intentionally evolving during this early implementation.

Architecture decisions are recorded under [`docs/architecture-decisions`](./docs/architecture-decisions/).

## Security and operational limits

The offline Compose gateway has no caller authentication and uses a fixed demonstration organization. Published ports bind to loopback, but local-only settings are not a production security boundary. The gateway has no real provider adapter, stream forwarding, active-run kill switch, encrypted provider credentials, role-based administration, or production-grade rate limiting. Production authentication, authorization, and deployment hardening remain outside the current implementation.

No external account, service, or chargeable infrastructure is created by local development. Cloudflare deployment configuration is not yet implemented.

## License & Custom Work

[![Hire me](https://img.shields.io/badge/Open%20to%20work-work%40withrana.com-brightgreen)](mailto:work@withrana.com) [![LinkedIn](https://img.shields.io/badge/LinkedIn-workwithrana-0A66C2?style=flat&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/workwithrana)
[![Upwork](https://img.shields.io/badge/Upwork-Hire%20Me-14A800?style=flat&logo=upwork&logoColor=white)](https://www.upwork.com/freelancers/~01bbcf6edb91a8df5f)
[![Contra](https://img.shields.io/badge/Contra-Hire%20Me-000000?style=flat)](https://contra.com/ranajahanzaib/)

**License:** MIT, see [LICENSE](LICENSE). Free for personal, academic, and commercial use.

**Author:** Rana Jahanzaib

**Need this built for your stack?** Email me what you're working on: work@withrana.com

# Implementation status

TokenGuard is an early-stage project. This page describes the behavior available in the repository today and the major areas that are not part of the current release.

## Available

- Local Docker Compose demonstration with a simulated inference gateway, PostgreSQL budget admission, a DuckDB analytics API, and a React dashboard.
- Reproducible synthetic usage events with explicit labels for simulated activity and estimated costs.
- OTLP/HTTP JSON and protobuf trace ingestion, optional gzip, GenAI usage normalization, span deduplication, and partial-success responses.
- OpenTelemetry Collector configuration for OTLP/gRPC and HTTP ingestion, with batched gzip forwarding to analytics. Container startup and end-to-end forwarding have not yet been verified.
- Dashboard summaries and detail tables backed by persisted demo analytics.
- Go, Python, and TypeScript checks in local development and CI.

## Not included yet

- Live OpenAI, Anthropic, Gemini, or compatible-provider inference; streaming and cancellation.
- Production authentication, scoped credentials, organization and tenant isolation, or administrative access controls.
- Hierarchical budgets, versioned pricing, policy authoring, model routing, kill switches, or durable settlement reconciliation.
- Durable telemetry queues, a transactional outbox, Parquet archival, or invoice reconciliation.
- Connected dashboard controls for policies, budgets, routing, pricing, reports, or enforcement history.
- Cloud deployment configuration and operational guarantees for production workloads.

The Compose stack is intended for local evaluation. Its gateway runs without caller authentication in simulated mode, and its published ports bind to loopback. See the [README](../README.md) for setup and security details.

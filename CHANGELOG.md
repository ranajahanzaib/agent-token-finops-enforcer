# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Local Compose demonstration with a simulated gateway, persisted demo analytics, and dashboard.
- OTLP/HTTP JSON and protobuf ingestion with optional gzip, GenAI normalization, deduplication, and partial-success responses.
- OpenTelemetry Collector configuration for gRPC and HTTP ingress.

### Changed

- Generate a local PostgreSQL password during setup, keep it in the ignored `.env` file, and bind published ports to loopback.

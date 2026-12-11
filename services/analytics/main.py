"""Persisted telemetry analytics API. Demo events are explicitly simulated."""
from __future__ import annotations

import gzip
import io
import json
import os
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import duckdb
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from google.protobuf.json_format import MessageToJson, Parse, ParseError
from google.protobuf.message import DecodeError
from google.rpc.status_pb2 import Status
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
    ExportTraceServiceResponse,
)
from pydantic import BaseModel, Field

DB_PATH = Path(os.getenv("TOKENGUARD_ANALYTICS_DB", str(Path(__file__).parent / "data" / "analytics.duckdb")))
OTLP_MAX_COMPRESSED_BYTES = int(os.getenv("TOKENGUARD_OTLP_MAX_COMPRESSED_BYTES", str(16 * 1024 * 1024)))
OTLP_MAX_DECOMPRESSED_BYTES = int(os.getenv("TOKENGUARD_OTLP_MAX_DECOMPRESSED_BYTES", str(64 * 1024 * 1024)))
OTLP_NORMALIZATION_VERSION = "tokenguard.genai.v1"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
app = FastAPI(title="TokenGuard Analytics", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("DASHBOARD_ORIGIN", "http://localhost:3000").split(","), allow_methods=["GET", "POST"], allow_headers=["*"])


def connect() -> duckdb.DuckDBPyConnection:
    return duckdb.connect(str(DB_PATH))


def initialize() -> None:
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS usage_events (
            usage_id VARCHAR PRIMARY KEY, organization_id VARCHAR NOT NULL, project_id VARCHAR NOT NULL,
            feature_id VARCHAR, tenant_id VARCHAR, user_id VARCHAR, run_id VARCHAR, outcome_id VARCHAR,
            trace_id VARCHAR, span_id VARCHAR, gateway_request_id VARCHAR, provider_request_id VARCHAR,
            provider VARCHAR NOT NULL, requested_model VARCHAR, served_model VARCHAR,
            input_tokens BIGINT, output_tokens BIGINT, estimated_cost DECIMAL(20,8),
            status VARCHAR NOT NULL, enforcement_mode VARCHAR NOT NULL, usage_source VARCHAR NOT NULL,
            created_at TIMESTAMPTZ NOT NULL, cached_input_tokens BIGINT,
            cache_creation_tokens BIGINT, reasoning_tokens BIGINT, conversation_id VARCHAR,
            agent_name VARCHAR, operation_name VARCHAR, provider_response_id VARCHAR,
            finish_reasons VARCHAR, semconv_version VARCHAR, normalization_version VARCHAR,
            instrumentation_scope_name VARCHAR, instrumentation_scope_version VARCHAR
        )""")
        # Upgrade databases created by earlier demo builds without discarding telemetry.
        for column, sql_type in (
            ("cached_input_tokens", "BIGINT"), ("cache_creation_tokens", "BIGINT"),
            ("reasoning_tokens", "BIGINT"), ("conversation_id", "VARCHAR"),
            ("agent_name", "VARCHAR"), ("operation_name", "VARCHAR"),
            ("provider_response_id", "VARCHAR"), ("finish_reasons", "VARCHAR"),
            ("semconv_version", "VARCHAR"), ("normalization_version", "VARCHAR"),
            ("instrumentation_scope_name", "VARCHAR"), ("instrumentation_scope_version", "VARCHAR"),
        ):
            db.execute(f"ALTER TABLE usage_events ADD COLUMN IF NOT EXISTS {column} {sql_type}")
        db.execute("""CREATE TABLE IF NOT EXISTS budget_policies (
            organization_id VARCHAR NOT NULL, project_id VARCHAR NOT NULL, period VARCHAR NOT NULL,
            limit_usd DECIMAL(20,8) NOT NULL CHECK(limit_usd >= 0), source VARCHAR NOT NULL,
            PRIMARY KEY (organization_id, project_id, period)
        )""")
        count = db.execute("SELECT count(*) FROM usage_events").fetchone()[0]
        if count == 0:
            seed_demo(db)
        db.execute("INSERT INTO budget_policies VALUES ('demo-org','production','daily',25.00,'seeded-demo-policy') ON CONFLICT DO NOTHING")


def seed_demo(db: duckdb.DuckDBPyConnection) -> None:
    """Reproducible local demo rows; they are never labeled provider billed."""
    now = datetime.now(UTC)
    features = [("support-copilot", "Support Copilot"), ("code-review", "Code Review"), ("doc-intake", "Document Intake"), ("incident-triage", "Incident Triage")]
    models = [("openai", "gpt-4.1-mini"), ("anthropic", "claude-3-5-haiku"), ("google", "gemini-2.5-flash")]
    rows = []
    for i in range(96):
        feature, _ = features[(i * 7 + i // 5) % len(features)]
        provider, model = models[(i + i // 9) % len(models)]
        inp = 700 + (i * 239) % 7000
        out = 90 + (i * 71) % 1800
        rate = [0.0000004, 0.00000035, 0.0000003][models.index((provider, model))]
        cost = round(inp * rate + out * rate * 3, 8)
        status = "success" if i % 9 != 0 else "failed"
        rows.append((f"demo-{i:04d}", "demo-org", "production", feature, f"tenant-{i % 8 + 1:02d}", f"user-{i % 17 + 1:02d}", f"run-{i // 2:04d}", f"outcome-{i // 3:04d}" if status == "success" else None, f"trace-demo-{i:04d}", f"span-demo-{i:04d}", f"req-demo-{i:04d}", None, provider, model, model, inp, out, cost, status, "simulated", "simulated", now - timedelta(minutes=(96-i)*13)))
    columns = "usage_id,organization_id,project_id,feature_id,tenant_id,user_id,run_id,outcome_id,trace_id,span_id,gateway_request_id,provider_request_id,provider,requested_model,served_model,input_tokens,output_tokens,estimated_cost,status,enforcement_mode,usage_source,created_at"
    db.executemany(f"INSERT INTO usage_events ({columns}) VALUES ({','.join('?' for _ in range(22))})", rows)


class UsageEvent(BaseModel):
    usage_id: str = Field(min_length=1, max_length=128)
    organization_id: str = Field(min_length=1, max_length=128)
    project_id: str = Field(min_length=1, max_length=128)
    provider: str
    estimated_cost: Decimal | None = Field(default=None, ge=0)
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    status: str = "success"
    usage_source: str = "otlp"
    enforcement_mode: str = "monitored"
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    feature_id: str | None = None
    tenant_id: str | None = None
    user_id: str | None = None
    run_id: str | None = None
    outcome_id: str | None = None
    trace_id: str | None = None
    span_id: str | None = None
    gateway_request_id: str | None = None
    provider_request_id: str | None = None
    requested_model: str | None = None
    served_model: str | None = None
    cached_input_tokens: int | None = Field(default=None, ge=0)
    cache_creation_tokens: int | None = Field(default=None, ge=0)
    reasoning_tokens: int | None = Field(default=None, ge=0)
    conversation_id: str | None = None
    agent_name: str | None = None
    operation_name: str | None = None
    provider_response_id: str | None = None
    finish_reasons: str | None = None
    semconv_version: str | None = None
    normalization_version: str | None = None
    instrumentation_scope_name: str | None = None
    instrumentation_scope_version: str | None = None


initialize()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "storage": "duckdb", "mode": "offline-capable"}


@app.get("/api/v1/analytics/overview")
def overview(organization_id: str = "demo-org") -> dict[str, Any]:
    with connect() as db:
        spend, requests, wins, failures, input_tokens, output_tokens = db.execute("""SELECT
          sum(estimated_cost), count(*), count(DISTINCT outcome_id) FILTER (WHERE outcome_id IS NOT NULL),
          count(*) FILTER (WHERE status='failed'), sum(input_tokens), sum(output_tokens)
          FROM usage_events WHERE organization_id=?""", [organization_id]).fetchone()
        features = db.execute("""SELECT feature_id, sum(estimated_cost) spend,
          count(*) requests, count(*) FILTER (WHERE status='failed') failures,
          count(DISTINCT outcome_id) FILTER (WHERE outcome_id IS NOT NULL) outcomes
          FROM usage_events WHERE organization_id=? GROUP BY 1 ORDER BY spend DESC""", [organization_id]).fetchall()
        models = db.execute("""SELECT served_model, count(*) requests, sum(estimated_cost) spend,
          count(DISTINCT outcome_id) FILTER (WHERE outcome_id IS NOT NULL) outcomes
          FROM usage_events WHERE organization_id=? GROUP BY 1 ORDER BY requests DESC""", [organization_id]).fetchall()
        tenants = db.execute("""SELECT tenant_id, count(*) requests, sum(estimated_cost) spend,
          count(DISTINCT outcome_id) FILTER (WHERE outcome_id IS NOT NULL) outcomes
          FROM usage_events WHERE organization_id=? GROUP BY 1 ORDER BY spend DESC NULLS LAST""", [organization_id]).fetchall()
        runs = db.execute("""SELECT run_id, feature_id, count(*) requests,
          count(*) FILTER (WHERE status='failed') failures, sum(estimated_cost) spend,
          count(DISTINCT outcome_id) FILTER (WHERE outcome_id IS NOT NULL) outcomes,
          max(created_at) last_seen FROM usage_events WHERE organization_id=? GROUP BY 1,2
          ORDER BY last_seen DESC LIMIT 100""", [organization_id]).fetchall()
        recent = db.execute("SELECT usage_id, feature_id, tenant_id, served_model, estimated_cost, status, enforcement_mode, usage_source, created_at FROM usage_events WHERE organization_id=? ORDER BY created_at DESC LIMIT 12", [organization_id]).fetchall()
        budget = db.execute("SELECT limit_usd FROM budget_policies WHERE organization_id=? AND project_id='production' AND period='daily'", [organization_id]).fetchone()
        series = db.execute("""SELECT date_trunc('hour', created_at) bucket, feature_id, sum(estimated_cost) spend
          FROM usage_events WHERE organization_id=? AND created_at >= now() - INTERVAL '24 hours'
          GROUP BY 1,2 ORDER BY 1,2""", [organization_id]).fetchall()
    amount = float(spend or 0)
    budget_limit = float(budget[0]) if budget else None
    return {"organization_id": organization_id, "currency": "USD", "source_disclosure": "Seeded rows are simulated; estimated costs are not provider invoices.", "spend": amount, "requests": requests, "successful_outcomes": wins, "failed_requests": failures, "cost_per_outcome": amount / wins if wins else None, "input_tokens": input_tokens or 0, "output_tokens": output_tokens or 0, "budget": {"limit": budget_limit, "reserved": None, "utilization": amount / budget_limit if budget_limit else None}, "estimated_avoided_usd": 0.0, "features": [{"feature": f, "spend": float(s), "requests": n, "failures": e, "outcomes": o, "cost_per_outcome": float(s) / o if o else None} for f,s,n,e,o in features], "models": [{"model": m, "requests": n, "spend": float(s) if s is not None else None, "outcomes": o} for m,n,s,o in models], "tenants": [{"tenant": t or "unattributed", "requests": n, "spend": float(s) if s is not None else None, "outcomes": o} for t,n,s,o in tenants], "runs": [{"run": r, "feature": f, "requests": n, "failures": e, "spend": float(s) if s is not None else None, "outcomes": o, "last_seen": at.isoformat()} for r,f,n,e,s,o,at in runs], "time_series": [{"bucket": t.isoformat(), "feature": f, "spend": float(s) if s is not None else None} for t,f,s in series], "recent_events": [{"id": r[0], "feature": r[1], "tenant": r[2], "model": r[3], "cost": float(r[4]) if r[4] is not None else None, "status": r[5], "mode": r[6], "source": r[7], "created_at": r[8].isoformat()} for r in recent]}


@app.post("/api/v1/usage", status_code=202)
def ingest(event: UsageEvent) -> dict[str, str]:
    values = event.model_dump()
    if values["created_at"].tzinfo is None:
        values["created_at"] = values["created_at"].replace(tzinfo=UTC)
    try:
        with connect() as db:
            inserted = persist_usage(db, values)
    except duckdb.ConstraintException:
        return {"status": "duplicate", "usage_id": event.usage_id}
    return {"status": "accepted" if inserted else "duplicate", "usage_id": event.usage_id}


def persist_usage(db: duckdb.DuckDBPyConnection, values: dict[str, Any]) -> bool:
    """Insert a normalized event once; return False for a previously accepted ID."""
    columns = tuple(UsageEvent.model_fields)
    names = ",".join(columns)
    placeholders = ",".join("?" for _ in columns)
    result = db.execute(
        f"INSERT INTO usage_events ({names}) VALUES ({placeholders}) ON CONFLICT (usage_id) DO NOTHING RETURNING usage_id",
        [values.get(name) for name in columns],
    ).fetchone()
    return result is not None


def _any_value(value: Any) -> Any:
    kind = value.WhichOneof("value")
    if kind == "string_value":
        return value.string_value
    if kind == "int_value":
        return value.int_value
    if kind == "double_value":
        return value.double_value
    if kind == "bool_value":
        return value.bool_value
    if kind == "array_value":
        return [_any_value(item) for item in value.array_value.values]
    if kind == "kvlist_value":
        return {item.key: _any_value(item.value) for item in value.kvlist_value.values}
    return None


def _span_attributes(span: Any) -> dict[str, Any]:
    return {item.key: _any_value(item.value) for item in span.attributes}


def _normalize_span(
    span: Any,
    resource_attributes: dict[str, Any],
    scope_name: str,
    scope_version: str,
    schema_url: str,
) -> UsageEvent | None:
    attrs = resource_attributes | _span_attributes(span)
    # Generic traces are valid OTLP but are outside this GenAI usage projection.
    token_names = ("gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens", "gen_ai.usage.prompt_tokens", "gen_ai.usage.completion_tokens")
    if not any(attrs.get(name) is not None for name in token_names):
        return None
    if len(span.trace_id) != 16 or len(span.span_id) != 8:
        raise ValueError("GenAI usage spans require 16-byte trace IDs and 8-byte span IDs")

    def token(*names: str) -> int | None:
        for name in names:
            value = attrs.get(name)
            if value is not None:
                if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                    raise ValueError(f"{name} must be a non-negative integer")
                return value
        return None

    start = span.start_time_unix_nano
    created_at = datetime.fromtimestamp(start / 1_000_000_000, UTC) if start else datetime.now(UTC)
    status = "failed" if span.status.code == 2 else "success"
    reasons = attrs.get("gen_ai.response.finish_reasons")
    if isinstance(reasons, list):
        reasons = ",".join(str(reason) for reason in reasons)
    return UsageEvent(
        usage_id=f"otlp-{span.trace_id.hex()}-{span.span_id.hex()}",
        organization_id=str(attrs.get("tokenguard.organization.id", "unattributed")),
        project_id=str(attrs.get("tokenguard.project.id", "unattributed")),
        feature_id=attrs.get("tokenguard.feature.id"), tenant_id=attrs.get("tokenguard.tenant.id"),
        user_id=attrs.get("tokenguard.user.id"), run_id=attrs.get("tokenguard.run.id"),
        outcome_id=attrs.get("tokenguard.outcome.id"), trace_id=span.trace_id.hex(), span_id=span.span_id.hex(),
        gateway_request_id=attrs.get("tokenguard.request.id"), provider_request_id=attrs.get("gen_ai.response.id"),
        provider=str(attrs.get("gen_ai.provider.name") or attrs.get("gen_ai.system") or "unknown"),
        requested_model=attrs.get("gen_ai.request.model"), served_model=attrs.get("gen_ai.response.model"),
        input_tokens=token("gen_ai.usage.input_tokens", "gen_ai.usage.prompt_tokens"),
        output_tokens=token("gen_ai.usage.output_tokens", "gen_ai.usage.completion_tokens"),
        cached_input_tokens=token("gen_ai.usage.cache_read.input_tokens"),
        cache_creation_tokens=token("gen_ai.usage.cache_creation.input_tokens"),
        reasoning_tokens=token("gen_ai.usage.reasoning.output_tokens"),
        conversation_id=attrs.get("gen_ai.conversation.id"), agent_name=attrs.get("gen_ai.agent.name"),
        operation_name=attrs.get("gen_ai.operation.name"), provider_response_id=attrs.get("gen_ai.response.id"),
        finish_reasons=str(reasons) if reasons is not None else None,
        semconv_version=str(attrs.get("otel.semconv.version") or attrs.get("gen_ai.semantic_conventions.version") or schema_url or "unknown"),
        instrumentation_scope_name=scope_name or None,
        instrumentation_scope_version=scope_version or None,
        normalization_version=OTLP_NORMALIZATION_VERSION, usage_source="otlp", enforcement_mode="monitored",
        status=status, created_at=created_at,
    )


async def _read_limited(request: Request, limit: int) -> bytes:
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise ValueError("OTLP request body exceeds the configured size limit")
        chunks.append(chunk)
    return b"".join(chunks)


def _otlp_response(content_type: str, *, rejected: int = 0, message: str = "", status: int = 200) -> Response:
    if content_type == "application/x-protobuf":
        if status == 200:
            body = ExportTraceServiceResponse()
            if rejected:
                body.partial_success.rejected_spans = rejected
                body.partial_success.error_message = message
            payload = body.SerializeToString()
        else:
            payload = Status(code=3, message=message).SerializeToString()
        return Response(payload, status_code=status, media_type="application/x-protobuf")
    if status == 200:
        body_dict: dict[str, Any] = {}
        if rejected:
            body_dict = {"partialSuccess": {"rejectedSpans": str(rejected), "errorMessage": message}}
        return Response(json.dumps(body_dict), status_code=status, media_type="application/json")
    body = MessageToJson(Status(code=3, message=message), preserving_proto_field_name=False)
    return Response(body, status_code=status, media_type="application/json")


@app.post("/v1/traces")
async def ingest_otlp(request: Request) -> Response:
    """Accept OTLP/HTTP protobuf or JSON, with bounded optional gzip decoding."""
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type not in {"application/json", "application/x-protobuf"}:
        return _otlp_response("application/x-protobuf", status=415, message="Content-Type must be application/json or application/x-protobuf")
    try:
        payload = await _read_limited(request, OTLP_MAX_COMPRESSED_BYTES)
    except ValueError as exc:
        return _otlp_response(content_type, status=413, message=str(exc))
    encoding = request.headers.get("content-encoding", "identity").lower().strip()
    if encoding == "gzip":
        try:
            with gzip.GzipFile(fileobj=io.BytesIO(payload)) as compressed:
                payload = compressed.read(OTLP_MAX_DECOMPRESSED_BYTES + 1)
            if len(payload) > OTLP_MAX_DECOMPRESSED_BYTES:
                return _otlp_response(content_type, status=413, message="Decompressed OTLP request exceeds the configured size limit")
        except (OSError, EOFError) as exc:
            return _otlp_response(content_type, status=400, message=f"Malformed gzip OTLP payload: {exc}")
    elif encoding not in {"", "identity"}:
        return _otlp_response(content_type, status=415, message=f"Unsupported Content-Encoding: {encoding}")
    elif len(payload) > OTLP_MAX_DECOMPRESSED_BYTES:
        return _otlp_response(content_type, status=413, message="OTLP request exceeds the configured size limit")

    otlp_request = ExportTraceServiceRequest()
    try:
        if content_type == "application/x-protobuf":
            otlp_request.ParseFromString(payload)
        else:
            Parse(payload.decode("utf-8"), otlp_request)
    except (DecodeError, ParseError, UnicodeDecodeError, ValueError) as exc:
        return _otlp_response(content_type, status=400, message=f"Malformed OTLP trace request: {exc}")

    rejected = 0
    errors: set[str] = set()
    with connect() as db:
        for resource_spans in otlp_request.resource_spans:
            resource_attrs = {item.key: _any_value(item.value) for item in resource_spans.resource.attributes}
            for scope_spans in resource_spans.scope_spans:
                for span in scope_spans.spans:
                    try:
                        event = _normalize_span(
                            span,
                            resource_attrs,
                            scope_spans.scope.name,
                            scope_spans.scope.version,
                            scope_spans.schema_url or resource_spans.schema_url,
                        )
                        if event is not None:
                            values = event.model_dump()
                            if not persist_usage(db, values):
                                continue  # Idempotent retry: the span was already durably accepted.
                    except (ValueError, TypeError) as exc:
                        rejected += 1
                        errors.add(str(exc))
    return _otlp_response(content_type, rejected=rejected, message="; ".join(sorted(errors))[:512])

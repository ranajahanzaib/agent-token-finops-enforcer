import gzip
import json
from uuid import uuid4

from fastapi.testclient import TestClient
from google.protobuf.json_format import MessageToDict
from google.rpc.status_pb2 import Status
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
    ExportTraceServiceResponse,
)

from main import app

client = TestClient(app)


def test_overview_uses_seeded_persisted_events():
    response = client.get("/api/v1/analytics/overview")
    assert response.status_code == 200
    data = response.json()
    assert data["requests"] > 0
    assert data["spend"] > 0
    assert data["successful_outcomes"] > 0
    assert data["budget"]["limit"] == 25
    assert data["time_series"]
    assert "simulated" in data["source_disclosure"]


def test_usage_ingest_is_idempotent():
    event = {
        "usage_id": f"test-idempotency-{uuid4()}",
        "organization_id": "test-org",
        "project_id": "test-project",
        "provider": "test",
        "estimated_cost": 0.125,
        "input_tokens": 100,
        "output_tokens": 25,
    }
    assert client.post("/api/v1/usage", json=event).json()["status"] == "accepted"
    assert client.post("/api/v1/usage", json=event).json()["status"] == "duplicate"


def _otlp_request(*, valid_span: bool = True, legacy_genai: bool = False) -> ExportTraceServiceRequest:
    from uuid import uuid4

    payload = ExportTraceServiceRequest()
    resource = payload.resource_spans.add()
    scope = resource.scope_spans.add()
    scope.scope.name = "tokenguard-test"
    scope.scope.version = "1.45.0"
    span = scope.spans.add()
    span.trace_id = uuid4().bytes
    if valid_span:
        span.span_id = uuid4().bytes[:8]
    span.start_time_unix_nano = 1_700_000_000_000_000_000
    attributes = {
        "gen_ai.provider.name": "openai",
        "gen_ai.request.model": "gpt-test",
        "gen_ai.usage.cache_read.input_tokens": 40,
        "gen_ai.usage.reasoning.output_tokens": 5,
        "gen_ai.response.id": "resp-test",
        "gen_ai.response.finish_reasons": ["stop"],
        "tokenguard.organization.id": "otlp-test-org",
        "tokenguard.project.id": "otlp-test-project",
        "tokenguard.feature.id": "support-copilot",
    }
    if legacy_genai:
        attributes.pop("gen_ai.provider.name")
        attributes.update({
            "gen_ai.system": "anthropic",
            "gen_ai.usage.prompt_tokens": 100,
            "gen_ai.usage.completion_tokens": 25,
        })
    else:
        attributes.update({"gen_ai.usage.input_tokens": 100, "gen_ai.usage.output_tokens": 25})
    for key, value in attributes.items():
        attribute = span.attributes.add(key=key)
        if isinstance(value, int):
            attribute.value.int_value = value
        elif isinstance(value, list):
            for member in value:
                attribute.value.array_value.values.add().string_value = member
        else:
            attribute.value.string_value = value
    return payload


def test_otlp_accepts_protobuf_and_deduplicates_spans():
    request = _otlp_request()
    trace_id = request.resource_spans[0].scope_spans[0].spans[0].trace_id.hex()
    payload = request.SerializeToString()
    headers = {"content-type": "application/x-protobuf"}
    first = client.post("/v1/traces", content=payload, headers=headers)
    second = client.post("/v1/traces", content=payload, headers=headers)
    assert first.status_code == second.status_code == 200
    assert ExportTraceServiceResponse.FromString(first.content).partial_success.rejected_spans == 0
    from main import connect

    with connect() as db:
        row = db.execute(
            "SELECT provider, requested_model, input_tokens, cached_input_tokens, reasoning_tokens, "
            "provider_response_id, finish_reasons, semconv_version, normalization_version, "
            "instrumentation_scope_name, instrumentation_scope_version "
            "FROM usage_events WHERE organization_id='otlp-test-org' AND project_id='otlp-test-project' AND trace_id=?",
            [trace_id],
        ).fetchone()
    assert row == (
        "openai", "gpt-test", 100, 40, 5, "resp-test", "stop", "unknown",
        "tokenguard.genai.v1", "tokenguard-test", "1.45.0",
    )


def test_otlp_accepts_json_and_gzip():
    request = _otlp_request()
    trace_id = request.resource_spans[0].scope_spans[0].spans[0].trace_id.hex()
    payload = MessageToDict(request, preserving_proto_field_name=False)
    encoded = json.dumps(payload).encode()
    response = client.post(
        "/v1/traces", content=gzip.compress(encoded),
        headers={"content-type": "application/json", "content-encoding": "gzip"},
    )
    assert response.status_code == 200
    assert response.json() == {}
    from main import connect

    with connect() as db:
        assert db.execute("SELECT count(*) FROM usage_events WHERE trace_id=?", [trace_id]).fetchone()[0] == 1


def test_otlp_maps_legacy_genai_attributes():
    request = _otlp_request(legacy_genai=True)
    trace_id = request.resource_spans[0].scope_spans[0].spans[0].trace_id.hex()
    response = client.post(
        "/v1/traces", content=request.SerializeToString(),
        headers={"content-type": "application/x-protobuf"},
    )
    assert response.status_code == 200
    from main import connect

    with connect() as db:
        row = db.execute(
            "SELECT provider, input_tokens, output_tokens FROM usage_events WHERE trace_id=?",
            [trace_id],
        ).fetchone()
    assert row == ("anthropic", 100, 25)


def test_otlp_returns_partial_success_for_invalid_genai_span():
    response = client.post(
        "/v1/traces", content=_otlp_request(valid_span=False).SerializeToString(),
        headers={"content-type": "application/x-protobuf"},
    )
    assert response.status_code == 200
    partial = ExportTraceServiceResponse.FromString(response.content).partial_success
    assert partial.rejected_spans == 1
    assert "trace IDs" in partial.error_message


def test_otlp_rejects_malformed_payload_and_unsupported_encoding():
    malformed = client.post("/v1/traces", content=b"not-protobuf", headers={"content-type": "application/x-protobuf"})
    unsupported = client.post("/v1/traces", content=b"{}", headers={"content-type": "application/json", "content-encoding": "br"})
    malformed_gzip = client.post(
        "/v1/traces", content=b"not-gzip",
        headers={"content-type": "application/json", "content-encoding": "gzip"},
    )
    protobuf_status = Status.FromString(malformed.content)
    assert malformed.status_code == 400
    assert protobuf_status.message.startswith("Malformed OTLP")
    assert unsupported.status_code == 415
    assert malformed_gzip.status_code == 400

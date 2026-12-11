package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMockCompletionIsExplicitlySimulated(t *testing.T) {
	s := &server{demo: true}
	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"mock-small","messages":[{"role":"user","content":"hello"}],"max_tokens":32}`))
	res := httptest.NewRecorder()
	s.chat(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", res.Code, res.Body.String())
	}
	if res.Header().Get("X-TokenGuard-Mode") != "simulated" {
		t.Fatalf("mode header = %q", res.Header().Get("X-TokenGuard-Mode"))
	}
	if !strings.Contains(res.Body.String(), "Local TokenGuard mock response") {
		t.Fatalf("missing mock response: %s", res.Body.String())
	}
}

func TestMockRejectsUnknownProviderModel(t *testing.T) {
	s := &server{demo: true}
	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"gpt-real","messages":[{"role":"user","content":"hello"}]}`))
	res := httptest.NewRecorder()
	s.chat(res, req)
	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", res.Code)
	}
}

func TestConfiguredKeyIsRequired(t *testing.T) {
	s := &server{apiKey: "configured", demo: true}
	req := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"messages":[{"role":"user","content":"hello"}]}`))
	res := httptest.NewRecorder()
	s.chat(res, req)
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", res.Code)
	}
}

func TestCostMicrosRoundsUpDeterministically(t *testing.T) {
	if got := costMicros(1, 10); got != 13 {
		t.Fatalf("costMicros(1, 10) = %d, want 13", got)
	}
}

package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type server struct {
	db     *pgxpool.Pool
	apiKey string
	demo   bool
}
type inferRequest struct {
	Model    string `json:"model"`
	Messages []struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	} `json:"messages"`
	MaxTokens int `json:"max_tokens"`
}
type completion struct {
	Index        int     `json:"index"`
	Message      message `json:"message"`
	FinishReason string  `json:"finish_reason"`
}
type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}
type inferResponse struct {
	ID      string       `json:"id"`
	Object  string       `json:"object"`
	Model   string       `json:"model"`
	Choices []completion `json:"choices"`
	Usage   usage        `json:"usage"`
}
type usage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
	TotalTokens      int `json:"total_tokens"`
}

//go:embed schema.sql
var schema string

func main() {
	ctx := context.Background()
	var pool *pgxpool.Pool
	if dsn := os.Getenv("DATABASE_URL"); dsn != "" {
		var err error
		pool, err = pgxpool.New(ctx, dsn)
		if err != nil {
			log.Fatal(err)
		}
		defer pool.Close()
		if err = pool.Ping(ctx); err != nil {
			log.Fatal(err)
		}
		if err = migrate(ctx, pool); err != nil {
			log.Fatal(err)
		}
	}
	s := &server{db: pool, apiKey: os.Getenv("TOKENGUARD_API_KEY"), demo: os.Getenv("DEMO_MODE") == "true"}
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.health)
	mux.HandleFunc("/v1/chat/completions", s.chat)
	addr := os.Getenv("GATEWAY_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	srv := &http.Server{Addr: addr, Handler: secureHeaders(mux), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("TokenGuard gateway listening on %s (demo=%t)", addr, s.demo)
	log.Fatal(srv.ListenAndServe())
}
func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}
func (s *server) health(w http.ResponseWriter, r *http.Request) {
	if s.db != nil {
		if err := s.db.Ping(r.Context()); err != nil {
			http.Error(w, "database unavailable", 503)
			return
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok", "provider": "local-mock", "mode": map[bool]string{true: "simulated", false: "configured"}[s.demo]})
}
func (s *server) chat(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", 405)
		return
	}
	if s.apiKey == "" && !s.demo {
		http.Error(w, "gateway credentials are not configured", 503)
		return
	}
	if s.apiKey != "" && r.Header.Get("Authorization") != "Bearer "+s.apiKey {
		http.Error(w, "unauthorized", 401)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	defer r.Body.Close()
	var in inferRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(w, "invalid request", 400)
		return
	}
	if len(in.Messages) == 0 || in.MaxTokens < 0 || in.MaxTokens > 4096 {
		http.Error(w, "messages are required and max_tokens must be between 0 and 4096", 400)
		return
	}
	model := in.Model
	if model == "" {
		model = "mock-small"
	}
	if model != "mock-small" && model != "mock-large" {
		http.Error(w, "only mock-small and mock-large are available in offline mode", 400)
		return
	}
	var prompt strings.Builder
	for _, m := range in.Messages {
		if len(m.Content) > 100000 {
			http.Error(w, "message too large", 413)
			return
		}
		prompt.WriteString(m.Content)
		prompt.WriteByte(' ')
	}
	input := max(1, len([]rune(prompt.String()))/4)
	output := min(48, max(8, input/3))
	if in.MaxTokens > 0 && output > in.MaxTokens {
		output = in.MaxTokens
	}
	// Round upward in integer micro-USD; the mock has no real provider charge.
	maxOutput := in.MaxTokens
	if maxOutput == 0 {
		maxOutput = 4096
	}
	// Demonstration rate: $0.40/M input and $1.20/M output, in micro-USD.
	// Reserve against the caller's maximum output, not a likely response length.
	liability := costMicros(input, maxOutput)
	settled := costMicros(input, output)
	if s.db != nil {
		if err := s.reserveAndSettle(r.Context(), r.Header.Get("Idempotency-Key"), r.Header.Get("X-TokenGuard-Project"), r.Header.Get("X-TokenGuard-Feature"), liability, settled); err != nil {
			var denied budgetDenied
			if errors.As(err, &denied) {
				http.Error(w, denied.Error(), 402)
			} else {
				log.Printf("enforcement database error: %v", err)
				http.Error(w, "enforcement unavailable; request failed closed", 503)
			}
			return
		}
	} else if !s.demo {
		http.Error(w, "authoritative enforcement database is required", 503)
		return
	}
	out := inferResponse{ID: fmt.Sprintf("chatcmpl-%d", time.Now().UnixNano()), Object: "chat.completion", Model: model, Choices: []completion{{Index: 0, Message: message{Role: "assistant", Content: "Local TokenGuard mock response. Configure an upstream provider for live inference."}, FinishReason: "stop"}}, Usage: usage{PromptTokens: input, CompletionTokens: output, TotalTokens: input + output}}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-TokenGuard-Mode", map[bool]string{true: "simulated", false: "enforced"}[s.demo])
	_ = json.NewEncoder(w).Encode(out)
}

type budgetDenied string

func (e budgetDenied) Error() string { return string(e) }

func costMicros(inputTokens, outputTokens int) int64 {
	return int64((inputTokens*400 + outputTokens*1200 + 999) / 1000)
}
func migrate(ctx context.Context, p *pgxpool.Pool) error {
	for _, statement := range strings.Split(schema, ";") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := p.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}
func (s *server) reserveAndSettle(ctx context.Context, key, project, feature string, amount, settled int64) error {
	if key == "" {
		key = fmt.Sprintf("req-%d", time.Now().UnixNano())
	}
	if project == "" {
		project = "production"
	}
	if feature == "" {
		feature = "unattributed"
	}
	tx, err := s.db.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var existing string
	err = tx.QueryRow(ctx, "SELECT status FROM reservations WHERE idempotency_key=$1", key).Scan(&existing)
	if err == nil {
		return budgetDenied("duplicate idempotency key")
	}
	if err != pgx.ErrNoRows {
		return err
	}
	var limit, spent, reserved int64
	err = tx.QueryRow(ctx, "SELECT limit_micros,spent_micros,reserved_micros FROM budgets WHERE organization_id=$1 AND project_id=$2 FOR UPDATE", "demo-org", project).Scan(&limit, &spent, &reserved)
	if err != nil {
		return fmt.Errorf("budget not provisioned: %w", err)
	}
	if amount > limit-spent-reserved {
		return budgetDenied("budget reservation denied")
	}
	if _, err = tx.Exec(ctx, "UPDATE budgets SET reserved_micros=reserved_micros+$3 WHERE organization_id=$1 AND project_id=$2", "demo-org", project, amount); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "INSERT INTO reservations(idempotency_key,organization_id,project_id,feature_id,reserved_micros,settled_micros,status) VALUES($1,$2,$3,$4,$5,$6,'settled')", key, "demo-org", project, feature, amount, settled); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE budgets SET reserved_micros=reserved_micros-$3,spent_micros=spent_micros+$4 WHERE organization_id=$1 AND project_id=$2", "demo-org", project, amount, settled); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

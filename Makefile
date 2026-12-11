.PHONY: setup dev seed demo test lint build reset
setup:
	@if [ -n "$$POSTGRES_PASSWORD" ]; then :; elif [ ! -f .env ]; then umask 077; printf 'POSTGRES_PASSWORD=%s\n' "$$(python3 -c 'import secrets; print(secrets.token_hex(32))')" > .env; elif ! grep -q '^POSTGRES_PASSWORD=.' .env; then echo '.env must define a non-empty POSTGRES_PASSWORD' >&2; exit 1; fi
	cd apps/dashboard && pnpm install --frozen-lockfile
	cd services/analytics && uv sync --all-groups --locked
	cd services/gateway && go mod download
dev:
	docker compose up --build
seed:
	curl -fsS http://localhost:8000/api/v1/analytics/overview >/dev/null
	@echo "Deterministic synthetic telemetry is seeded on first analytics startup."
demo: dev
test:
	cd services/analytics && uv run pytest
	cd services/gateway && go test ./...
	cd apps/dashboard && pnpm build
lint:
	cd services/gateway && go vet ./...
	cd services/analytics && uv run ruff check .
	cd apps/dashboard && pnpm exec tsc --noEmit
build:
	cd services/gateway && go build ./...
	cd apps/dashboard && pnpm build
reset:
	docker compose down -v

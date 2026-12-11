CREATE TABLE IF NOT EXISTS budgets (
    organization_id text NOT NULL,
    project_id text NOT NULL,
    limit_micros bigint NOT NULL CHECK (limit_micros >= 0),
    spent_micros bigint NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
    reserved_micros bigint NOT NULL DEFAULT 0 CHECK (reserved_micros >= 0),
    PRIMARY KEY (organization_id, project_id)
);

CREATE TABLE IF NOT EXISTS reservations (
    idempotency_key text PRIMARY KEY,
    organization_id text NOT NULL,
    project_id text NOT NULL,
    feature_id text NOT NULL,
    reserved_micros bigint NOT NULL,
    settled_micros bigint NOT NULL,
    status text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO budgets (organization_id, project_id, limit_micros)
VALUES ('demo-org', 'production', 25000000)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS studio_brands (
 id uuid PRIMARY KEY, name text NOT NULL, tone text NOT NULL,
 facts text NOT NULL, colors text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_project_brands (
 project_id text PRIMARY KEY, brand_id uuid NOT NULL REFERENCES studio_brands(id)
);
CREATE TABLE IF NOT EXISTS studio_sessions (
 digest text PRIMARY KEY, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_operations (
 id uuid PRIMARY KEY, number bigint GENERATED ALWAYS AS IDENTITY (START WITH 1000000000000) UNIQUE,
 correlation_id uuid NOT NULL, project_id text NOT NULL, brand_id uuid NOT NULL REFERENCES studio_brands(id),
 user_id text NOT NULL, operation text NOT NULL CHECK (operation IN ('briefing','approve','activate')),
 idempotency_key text UNIQUE NOT NULL, request_digest text NOT NULL, payload jsonb NOT NULL,
 ad_id text, status text NOT NULL DEFAULT 'QUEUED', progress integer NOT NULL DEFAULT 0,
 started_at timestamptz NOT NULL DEFAULT now(), dispatched_at timestamptz, completed_at timestamptz,
 error text
);
CREATE INDEX IF NOT EXISTS studio_operations_status ON studio_operations(status);
CREATE TABLE IF NOT EXISTS studio_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id text NOT NULL,
 action text NOT NULL, entity_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

-- Freeze reviewed copy at the same transaction as the approval intent.
ALTER TABLE ai_ads ADD COLUMN IF NOT EXISTS studio_review_locked boolean NOT NULL DEFAULT false;
ALTER TABLE studio_operations ADD COLUMN IF NOT EXISTS result_checked_at timestamptz;

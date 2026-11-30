-- 003_events: activity timeline (also the transactional outbox), audit log, notifications,
-- workflow rules, webhooks, idempotency keys and failed jobs.

-- Written in the same transaction as the change it describes. A dispatcher later pushes each
-- undispatched row to the job queue, so a crash between commit and enqueue cannot lose an event.
CREATE TABLE activity_events (
  id            bigserial PRIMARY KEY,
  org_id        uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id    uuid,
  task_id       uuid,
  actor_id      uuid REFERENCES users(id),
  actor_kind    text NOT NULL DEFAULT 'user' CHECK (actor_kind IN ('user', 'system', 'integration')),
  type          text NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz
);
CREATE INDEX activity_org_idx ON activity_events (org_id, id DESC);
CREATE INDEX activity_task_idx ON activity_events (org_id, task_id, id DESC) WHERE task_id IS NOT NULL;
CREATE INDEX activity_project_idx ON activity_events (org_id, project_id, id DESC) WHERE project_id IS NOT NULL;
CREATE INDEX activity_undispatched_idx ON activity_events (id) WHERE dispatched_at IS NULL;

-- Append-only: a trigger blocks UPDATE and DELETE.
CREATE TABLE audit_events (
  id          bigserial PRIMARY KEY,
  org_id      uuid REFERENCES organizations(id) ON DELETE SET NULL,
  actor_id    uuid REFERENCES users(id),
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  request_id  text,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_org_idx ON audit_events (org_id, id DESC);
CREATE INDEX audit_entity_idx ON audit_events (org_id, entity_type, entity_id);

CREATE FUNCTION audit_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END $$;
CREATE TRIGGER audit_events_no_change BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_immutable();

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        text NOT NULL,
  title       text NOT NULL,
  body        text NOT NULL DEFAULT '',
  entity_type text,
  entity_id   uuid,
  dedupe_key  text NOT NULL UNIQUE,  -- a retried job cannot create the same notification twice
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, org_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id, org_id) WHERE read_at IS NULL;

CREATE TABLE workflow_rules (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  trigger    text NOT NULL CHECK (trigger IN ('task.created', 'task.status_changed')),
  conditions jsonb NOT NULL DEFAULT '{}',
  actions    jsonb NOT NULL,
  enabled    boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workflow_rules_org_idx ON workflow_rules (org_id, trigger) WHERE enabled;

CREATE TABLE workflow_runs (
  rule_id    uuid NOT NULL REFERENCES workflow_rules(id) ON DELETE CASCADE,
  event_id   bigint NOT NULL REFERENCES activity_events(id) ON DELETE CASCADE,
  org_id     uuid NOT NULL,
  outcome    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rule_id, event_id)  -- each rule runs at most once per event, even when the job retries
);

CREATE TABLE webhook_endpoints (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  url        text NOT NULL CHECK (url ~ '^https?://'),
  secret     text NOT NULL,
  events     text[] NOT NULL,
  enabled    boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX webhook_endpoints_org_idx ON webhook_endpoints (org_id) WHERE enabled;

CREATE TABLE webhook_deliveries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id   uuid NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  org_id        uuid NOT NULL,
  event_id      bigint NOT NULL,
  event_type    text NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts      integer NOT NULL DEFAULT 0,
  response_code integer,
  last_error    text,
  delivered_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (endpoint_id, event_id)
);

-- Inbound webhooks: the provider's delivery id is stored so a redelivery is ignored.
CREATE TABLE inbound_events (
  provider    text NOT NULL,
  delivery_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, delivery_id)
);

CREATE TABLE idempotency_keys (
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key             text NOT NULL,
  request_hash    text NOT NULL,
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE failed_jobs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue      text NOT NULL,
  job_id     text NOT NULL,
  job_name   text NOT NULL,
  data       jsonb NOT NULL,
  error      text NOT NULL,
  attempts   integer NOT NULL,
  failed_at  timestamptz NOT NULL DEFAULT now(),
  retried_at timestamptz,
  UNIQUE (queue, job_id)
);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'agent', 'viewer')),
  removed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, id)
);

-- Allow re-inviting an email after a user has been soft-removed
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_active_email
  ON users (LOWER(email))
  WHERE removed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_org_active
  ON users (organization_id, created_at ASC)
  WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  user_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, user_id)
    REFERENCES users(organization_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user
  ON sessions (organization_id, user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee_id UUID NULL,
  created_by UUID NOT NULL,
  first_agent_response_at TIMESTAMPTZ NULL,
  sla_due_at TIMESTAMPTZ NULL,
  sla_overdue_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, id),
  -- Composite FKs make cross-organization assignment/authorship impossible at the DB level
  FOREIGN KEY (organization_id, assignee_id)
    REFERENCES users(organization_id, id),
  FOREIGN KEY (organization_id, created_by)
    REFERENCES users(organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_tickets_org_created
  ON tickets (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tickets_org_filters
  ON tickets (organization_id, status, priority, assignee_id, created_at DESC);

-- Compact partial index specifically for the background SLA poller
CREATE INDEX IF NOT EXISTS idx_tickets_sla_pending
  ON tickets (sla_due_at ASC)
  WHERE priority IN ('high', 'urgent')
    AND status IN ('open', 'in_progress')
    AND first_agent_response_at IS NULL
    AND sla_overdue_at IS NULL
    AND sla_due_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  ticket_id UUID NOT NULL,
  author_id UUID NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, ticket_id)
    REFERENCES tickets(organization_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (organization_id, author_id)
    REFERENCES users(organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_comments_org_ticket
  ON comments (organization_id, ticket_id, created_at ASC);

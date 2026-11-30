-- 002_work: teams, invitations, projects, milestones, tasks, comments, attachments.
-- Every tenant-owned row carries org_id. Child rows reference (id, org_id) of their parent with a
-- composite foreign key, so the database itself refuses a task whose project belongs to another tenant.

CREATE TABLE invitations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email       citext NOT NULL,
  role        text NOT NULL CHECK (role IN ('org_owner', 'project_manager', 'member', 'auditor')),
  token_hash  text NOT NULL UNIQUE,
  invited_by  uuid NOT NULL REFERENCES users(id),
  expires_at  timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- Only one open invitation per email per organization.
CREATE UNIQUE INDEX invitations_open_uniq ON invitations (org_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE TABLE teams (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id)
);
CREATE UNIQUE INDEX teams_org_name_uniq ON teams (org_id, lower(name));

CREATE TABLE team_members (
  team_id  uuid NOT NULL,
  org_id   uuid NOT NULL,
  user_id  uuid NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id),
  FOREIGN KEY (team_id, org_id) REFERENCES teams (id, org_id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, user_id) REFERENCES memberships (org_id, user_id) ON DELETE CASCADE
);

CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  team_id     uuid,
  name        text NOT NULL CHECK (length(name) BETWEEN 3 AND 100),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'completed', 'archived')),
  priority    text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  due_date    date,
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 1,
  UNIQUE (id, org_id),
  FOREIGN KEY (team_id, org_id) REFERENCES teams (id, org_id)
);
CREATE UNIQUE INDEX projects_org_name_uniq ON projects (org_id, lower(name));
CREATE INDEX projects_org_status_idx ON projects (org_id, status, created_at DESC);

CREATE TABLE milestones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL,
  project_id uuid NOT NULL,
  name       text NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  due_date   date,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id),
  FOREIGN KEY (project_id, org_id) REFERENCES projects (id, org_id) ON DELETE CASCADE
);
CREATE INDEX milestones_project_idx ON milestones (org_id, project_id);

CREATE TABLE tasks (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL,
  project_id     uuid NOT NULL,
  milestone_id   uuid,
  parent_task_id uuid,
  number         integer NOT NULL,
  title          text NOT NULL CHECK (length(title) BETWEEN 2 AND 200),
  description    text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  status         text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'in_review', 'done')),
  priority       text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  assignee_id    uuid,
  due_date       date,
  started_at     timestamptz,
  completed_at   timestamptz,
  created_by     uuid NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1 CHECK (version > 0),  -- optimistic concurrency control
  UNIQUE (id, org_id),
  UNIQUE (org_id, number),
  CHECK (parent_task_id IS NULL OR parent_task_id <> id),
  CHECK ((status = 'done') = (completed_at IS NOT NULL)),
  FOREIGN KEY (project_id, org_id) REFERENCES projects (id, org_id) ON DELETE CASCADE,
  FOREIGN KEY (milestone_id, org_id) REFERENCES milestones (id, org_id) ON DELETE SET NULL (milestone_id),
  FOREIGN KEY (parent_task_id, org_id) REFERENCES tasks (id, org_id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, assignee_id) REFERENCES memberships (org_id, user_id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX tasks_project_idx ON tasks (org_id, project_id, status);
CREATE INDEX tasks_assignee_idx ON tasks (org_id, assignee_id, status) WHERE assignee_id IS NOT NULL;
CREATE INDEX tasks_parent_idx ON tasks (parent_task_id) WHERE parent_task_id IS NOT NULL;
CREATE INDEX tasks_due_open_idx ON tasks (org_id, due_date) WHERE status <> 'done' AND due_date IS NOT NULL;

CREATE TABLE comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL,
  task_id    uuid NOT NULL,
  author_id  uuid NOT NULL REFERENCES users(id),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at  timestamptz,
  deleted_at timestamptz,
  FOREIGN KEY (task_id, org_id) REFERENCES tasks (id, org_id) ON DELETE CASCADE
);
CREATE INDEX comments_task_idx ON comments (org_id, task_id, created_at);

CREATE TABLE attachments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL,
  task_id      uuid NOT NULL,
  uploaded_by  uuid NOT NULL REFERENCES users(id),
  file_name    text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  content_type text NOT NULL,
  size_bytes   integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  sha256       text NOT NULL,
  storage_key  text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (task_id, org_id) REFERENCES tasks (id, org_id) ON DELETE CASCADE
);
CREATE INDEX attachments_task_idx ON attachments (org_id, task_id);

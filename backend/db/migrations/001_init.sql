-- =====================================================================
-- PINNAPAY CRM — 001 INITIAL SCHEMA (PostgreSQL 13+)
--
-- Aligned with the frontend in PinnaPay_CRM/ (admin + manager pages):
--   * permissions  = 13 modules x 5 actions, same keys as js/users.js
--   * statuses     = same display strings the frontend uses ("Follow-up", ...)
--   * team         = manager -> assigned agents (manager_agents)
--   * offer        = fields live on the lead (one offer per lead)
--   * POS devices  = catalog (device_models) + quantities per merchant
--
-- Run with: npm run migrate   (each file runs inside one transaction)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- =====================================================================
-- 1. ROLES, MODULES, PERMISSIONS
-- =====================================================================

-- Three roles only. No Super Admin: every admin has equal full access.
-- data_scope decides which rows a role sees:
--   all  = everything, team = own + assigned agents' records, own = own records
CREATE TABLE roles (
  id          SMALLINT PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL UNIQUE,
  data_scope  TEXT NOT NULL CHECK (data_scope IN ('own', 'team', 'all'))
);

INSERT INTO roles (id, key, name, data_scope) VALUES
  (1, 'admin',   'Admin',   'all'),
  (2, 'manager', 'Manager', 'team'),
  (3, 'agent',   'Agent',   'own');

-- Same keys and order as MODULES in frontend js/users.js
CREATE TABLE modules (
  key         TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  sort_order  SMALLINT NOT NULL
);

INSERT INTO modules (key, name, sort_order) VALUES
  ('dashboard',     'Dashboard',             1),
  ('leads',         'Leads',                 2),
  ('merchants',     'Merchants',             3),
  ('devices',       'POS Devices',           4),
  ('applications',  'Applications',          5),
  ('attendance',    'Attendance',            6),
  ('dialpad',       'Dialpad Reports',       7),
  ('targets',       'Targets & Performance', 8),
  ('announcements', 'Announcements',         9),
  ('chat',          'Team Chat',            10),
  ('reports',       'Reports',              11),
  ('users',         'User Management',      12),
  ('settings',      'Settings',             13);

-- One row per toggle in the admin's per-user permission grid.
CREATE TABLE permissions (
  id             SERIAL PRIMARY KEY,
  module         TEXT NOT NULL REFERENCES modules(key) ON DELETE CASCADE,
  action         TEXT NOT NULL CHECK (action IN ('view', 'create', 'edit', 'delete', 'export')),
  -- TRUE = can never be switched on for a manager/agent (security guardrail)
  is_admin_only  BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (module, action)
);

INSERT INTO permissions (module, action)
SELECT m.key, a.action
FROM modules m
CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('delete'), ('export')) AS a(action);

-- User management and changing CRM-wide settings stay admin-only.
UPDATE permissions SET is_admin_only = TRUE
 WHERE module = 'users'
    OR (module = 'settings' AND action <> 'view');

-- Role defaults. Each user starts with these; admin can toggle per user.
CREATE TABLE role_permissions (
  role_id        SMALLINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id  INT      NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- Admin: everything
INSERT INTO role_permissions (role_id, permission_id)
SELECT 1, id FROM permissions;

-- Manager: no applications, attendance, user management
INSERT INTO role_permissions (role_id, permission_id)
SELECT 2, p.id
FROM permissions p
JOIN (VALUES
  ('dashboard', 'view'),
  ('leads', 'view'), ('leads', 'create'), ('leads', 'edit'),
  ('merchants', 'view'), ('merchants', 'create'), ('merchants', 'edit'),
  ('devices', 'view'), ('devices', 'create'), ('devices', 'edit'),
  ('dialpad', 'view'), ('dialpad', 'export'),
  ('targets', 'view'), ('targets', 'create'), ('targets', 'edit'), ('targets', 'export'),
  ('announcements', 'view'), ('announcements', 'create'),
  ('chat', 'view'), ('chat', 'create'),
  ('reports', 'view'), ('reports', 'export'),
  ('settings', 'view')
) AS d(module, action) ON d.module = p.module AND d.action = p.action;

-- Agent: no applications, attendance, user management, reports
INSERT INTO role_permissions (role_id, permission_id)
SELECT 3, p.id
FROM permissions p
JOIN (VALUES
  ('dashboard', 'view'),
  ('leads', 'view'), ('leads', 'create'), ('leads', 'edit'),
  ('merchants', 'view'), ('merchants', 'create'), ('merchants', 'edit'),
  ('devices', 'view'),
  ('dialpad', 'view'),
  ('targets', 'view'),
  ('announcements', 'view'),
  ('chat', 'view'), ('chat', 'create'),
  ('settings', 'view')
) AS d(module, action) ON d.module = p.module AND d.action = p.action;


-- =====================================================================
-- 2. USERS, TEAMS, PER-USER TOGGLES, SESSIONS
-- =====================================================================
CREATE TABLE users (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code         TEXT,                    -- company employee ID (attendance)
  name                  TEXT NOT NULL,
  email                 CITEXT NOT NULL,
  phone                 TEXT,
  role_id               SMALLINT NOT NULL REFERENCES roles(id),
  status                TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),

  -- Admin creates the user with a temporary password; user must change it.
  password_hash         TEXT NOT NULL,
  must_change_password  BOOLEAN NOT NULL DEFAULT TRUE,
  password_changed_at   TIMESTAMPTZ,
  failed_login_count    SMALLINT NOT NULL DEFAULT 0,
  locked_until          TIMESTAMPTZ,
  last_login_at         TIMESTAMPTZ,

  -- +1 whenever this user's permissions change (frontend can refresh menus)
  permissions_version   INT NOT NULL DEFAULT 1,

  -- External system identity mapping
  dialpad_user_id       TEXT,
  zkteco_user_id        TEXT,

  created_by            UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at            TIMESTAMPTZ
);
-- Unique among non-deleted users, so a deleted user's email can be reused.
CREATE UNIQUE INDEX uq_users_email         ON users(email)           WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_users_employee_code ON users(employee_code)   WHERE deleted_at IS NULL AND employee_code IS NOT NULL;
CREATE UNIQUE INDEX uq_users_dialpad       ON users(dialpad_user_id) WHERE deleted_at IS NULL AND dialpad_user_id IS NOT NULL;
CREATE UNIQUE INDEX uq_users_zkteco        ON users(zkteco_user_id)  WHERE deleted_at IS NULL AND zkteco_user_id IS NOT NULL;
CREATE INDEX idx_users_role ON users(role_id);

-- Manager -> agents they supervise (frontend: "Assign Team Agents").
CREATE TABLE manager_agents (
  manager_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (manager_id, agent_id),
  CHECK (manager_id <> agent_id)
);
CREATE INDEX idx_manager_agents_agent ON manager_agents(agent_id);

-- Per-user toggles. Final access = role default, overridden by a row here.
-- No row = follow role default. "Reset" = delete the row.
CREATE TABLE user_permission_overrides (
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id  INT  NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  is_granted     BOOLEAN NOT NULL,
  set_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  set_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission_id)
);

CREATE OR REPLACE FUNCTION check_permission_override() RETURNS trigger AS $$
DECLARE
  v_role       TEXT;
  v_admin_only BOOLEAN;
BEGIN
  SELECT r.key INTO v_role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = NEW.user_id;
  IF v_role = 'admin' THEN
    RAISE EXCEPTION 'Admins always have full access; their permissions cannot be changed';
  END IF;

  SELECT is_admin_only INTO v_admin_only FROM permissions WHERE id = NEW.permission_id;
  IF v_admin_only AND NEW.is_granted THEN
    RAISE EXCEPTION 'This permission is admin-only and cannot be given to a %', v_role;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_permission_override
  BEFORE INSERT OR UPDATE ON user_permission_overrides
  FOR EACH ROW EXECUTE FUNCTION check_permission_override();

CREATE OR REPLACE FUNCTION bump_permissions_version() RETURNS trigger AS $$
BEGIN
  UPDATE users SET permissions_version = permissions_version + 1
   WHERE id = COALESCE(NEW.user_id, OLD.user_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_bump_permissions_version
  AFTER INSERT OR UPDATE OR DELETE ON user_permission_overrides
  FOR EACH ROW EXECUTE FUNCTION bump_permissions_version();

-- Final permission list: one row per (user, module, action).
CREATE VIEW user_effective_permissions AS
SELECT
  u.id                                     AS user_id,
  p.id                                     AS permission_id,
  p.module,
  p.action,
  CASE WHEN r.key = 'admin' THEN TRUE
       ELSE COALESCE(o.is_granted, rp.permission_id IS NOT NULL)
  END                                      AS is_granted,
  (rp.permission_id IS NOT NULL)           AS role_default,
  (r.key <> 'admin' AND o.user_id IS NOT NULL) AS is_overridden,
  p.is_admin_only
FROM users u
JOIN roles r ON r.id = u.role_id
CROSS JOIN permissions p
LEFT JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_id = p.id
LEFT JOIN user_permission_overrides o ON o.user_id = u.id AND o.permission_id = p.id;

-- Refresh-token sessions (access token = short-lived JWT, not stored)
CREATE TABLE user_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash  TEXT NOT NULL UNIQUE,
  ip_address          TEXT,
  user_agent          TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ
);
CREATE INDEX idx_sessions_user ON user_sessions(user_id);


-- =====================================================================
-- 3. POS DEVICE CATALOG
-- =====================================================================
CREATE TABLE device_models (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   TEXT NOT NULL,
  type                   TEXT,                  -- Handheld POS, Countertop POS, ...
  model                  TEXT,
  description            TEXT,
  status                 TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  image_url              TEXT,
  default_monthly_lease  NUMERIC(12,2),
  created_by             UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at             TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_device_models_name ON device_models(lower(name)) WHERE deleted_at IS NULL;

INSERT INTO device_models (name, type, model, description, image_url) VALUES
  ('Clover Flex',         'Handheld POS',       'Flex',   'Portable payment terminal designed for counter, table-side and on-the-go transactions.', 'assets/Clover-Flex.png'),
  ('Clover Duo Station',  'Countertop POS',     'Duo',    'Dual-screen point-of-sale system designed for merchant and customer interaction.',        'assets/Clover-Duostation.png'),
  ('Clover Solo Station', 'Countertop POS',     'Solo',   'Countertop POS solution for managing sales and accepting payments.',                       'assets/Clover-Solostation.png'),
  ('Clover Mini',         'Countertop POS',     'Mini',   'Compact POS terminal for payment acceptance and business operations.',                     'assets/Clover-Mini.png'),
  ('Clover Pocket',       'Mobile POS',         'Pocket', 'Compact mobile payment device for merchants who need portability.',                        'assets/Clover-Flexpocket.png'),
  ('Clover Kiosk',        'Self-Service Kiosk', 'Kiosk',  'Self-service ordering and payment station for customer-facing businesses.',                'assets/Clover-Kiosk.png'),
  ('FD150',               'Countertop Terminal','FD150',  'First Data countertop payment terminal.',                                                   NULL);


-- =====================================================================
-- 4. LEADS  (offer fields live on the lead — offers are part of Leads)
-- =====================================================================
CREATE SEQUENCE lead_code_seq START 1001;

CREATE TABLE leads (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                     TEXT NOT NULL UNIQUE DEFAULT ('L-' || nextval('lead_code_seq')),
  business_name            TEXT NOT NULL,
  contact_name             TEXT,
  phone                    TEXT,
  email                    CITEXT,
  category                 TEXT,                -- Cafe, Restaurant, Mini Mart, ...
  city                     TEXT,
  state                    TEXT,
  country                  TEXT DEFAULT 'USA',
  website                  TEXT,
  source                   TEXT,                -- Cold Calling, Referral, ...

  status                   TEXT NOT NULL DEFAULT 'New' CHECK (status IN (
                             'New', 'Assigned', 'Contacted', 'Interested', 'Follow-up',
                             'Negotiation', 'Application Submitted', 'Closed Won',
                             'Closed Lost', 'Not Interested')),
  priority                 TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
  assigned_to              UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_at              TIMESTAMPTZ,

  -- Offer (shown inside the lead)
  offered_device_id        UUID REFERENCES device_models(id) ON DELETE SET NULL,
  offered_quantity         INT CHECK (offered_quantity > 0),
  offered_lease            NUMERIC(12,2),
  offered_rate             NUMERIC(6,3),        -- percent, 2.750 = 2.75%
  offered_transaction_fee  NUMERIC(12,2),
  offered_surcharge        TEXT,
  offered_promotion        TEXT,
  offered_details          TEXT,

  -- Current processing (competitive info)
  current_provider         TEXT,
  current_transaction_fee  TEXT,
  monthly_volume           NUMERIC(14,2),

  remarks                  TEXT,
  converted_merchant_id    UUID,                -- FK added after merchants

  created_by               UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at               TIMESTAMPTZ
);
CREATE INDEX idx_leads_assigned ON leads(assigned_to) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_status   ON leads(status)      WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_created  ON leads(created_at DESC) WHERE deleted_at IS NULL;
-- last 10 phone digits: duplicate check + Dialpad caller matching
CREATE INDEX idx_leads_phone_digits ON leads((right(regexp_replace(phone, '\D', '', 'g'), 10))) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_business_lower ON leads(lower(business_name)) WHERE deleted_at IS NULL;

CREATE TABLE lead_notes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_notes_lead ON lead_notes(lead_id, created_at DESC);

CREATE TABLE lead_followups (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  due_at      TIMESTAMPTZ NOT NULL,
  note        TEXT,
  is_done     BOOLEAN NOT NULL DEFAULT FALSE,
  done_at     TIMESTAMPTZ,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_followups_open ON lead_followups(lead_id, due_at) WHERE NOT is_done;

CREATE TABLE lead_activities (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);


-- =====================================================================
-- 5. MERCHANTS
-- =====================================================================
CREATE SEQUENCE merchant_code_seq START 1;

CREATE TABLE merchants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT NOT NULL UNIQUE DEFAULT ('M-' || lpad(nextval('merchant_code_seq')::text, 4, '0')),
  lead_id          UUID UNIQUE REFERENCES leads(id) ON DELETE SET NULL,
  business_name    TEXT NOT NULL,
  owner_name       TEXT,
  phone            TEXT,
  email            CITEXT,
  category         TEXT,
  address          TEXT,
  current_provider TEXT,                       -- frontend "provider"
  processor        TEXT,
  rate             NUMERIC(6,3),               -- percent
  monthly_volume   NUMERIC(14,2),              -- frontend "volume"
  avg_ticket       NUMERIC(12,2),              -- frontend "ticket"
  mid              TEXT,                       -- processor merchant ID
  status           TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN (
                     'Active', 'Pending', 'Inactive', 'Suspended', 'Closed')),
  owner_agent_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_merchants_mid ON merchants(mid) WHERE deleted_at IS NULL AND mid IS NOT NULL;
CREATE INDEX idx_merchants_owner  ON merchants(owner_agent_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_merchants_status ON merchants(status)         WHERE deleted_at IS NULL;
CREATE INDEX idx_merchants_phone_digits ON merchants((right(regexp_replace(phone, '\D', '', 'g'), 10))) WHERE deleted_at IS NULL;

ALTER TABLE leads
  ADD CONSTRAINT fk_leads_converted_merchant FOREIGN KEY (converted_merchant_id)
  REFERENCES merchants(id) ON DELETE SET NULL;

CREATE TABLE merchant_notes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  body         TEXT NOT NULL,
  created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_merchant_notes_merchant ON merchant_notes(merchant_id, created_at DESC);

CREATE TABLE merchant_activities (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  message      TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_merchant_activities_merchant ON merchant_activities(merchant_id, created_at DESC);


-- =====================================================================
-- 6. DEVICE ALLOCATIONS  (how many units of a model each merchant has)
-- =====================================================================
CREATE TABLE device_allocations (
  device_model_id  UUID NOT NULL REFERENCES device_models(id) ON DELETE CASCADE,
  merchant_id      UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  quantity         INT NOT NULL CHECK (quantity > 0),
  allocated_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  allocated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_model_id, merchant_id)
);
CREATE INDEX idx_device_allocations_merchant ON device_allocations(merchant_id);

CREATE TABLE device_notes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_model_id  UUID NOT NULL REFERENCES device_models(id) ON DELETE CASCADE,
  body             TEXT NOT NULL,
  created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 7. APPLICATIONS  (merchant application to the processor)
-- =====================================================================
CREATE SEQUENCE application_code_seq START 1001;

CREATE TABLE applications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE DEFAULT ('APP-' || nextval('application_code_seq')),
  lead_id           UUID REFERENCES leads(id) ON DELETE SET NULL,
  merchant_id       UUID REFERENCES merchants(id) ON DELETE SET NULL,
  business_name     TEXT NOT NULL,
  owner_name        TEXT,
  phone             TEXT,
  email             CITEXT,
  category          TEXT,
  address           TEXT,
  application_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  status            TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN (
                      'Draft', 'Submitted', 'Under Review', 'Pending Documents',
                      'Approved', 'Rejected', 'Activated')),
  agent_id          UUID REFERENCES users(id) ON DELETE SET NULL,
  device_model_id   UUID REFERENCES device_models(id) ON DELETE SET NULL,
  quantity          INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  lease             NUMERIC(12,2),
  rate              NUMERIC(6,3),
  transaction_fee   NUMERIC(12,2),
  surcharge         TEXT,
  documents         TEXT[] NOT NULL DEFAULT '{}',  -- checklist of documents received
  notes             TEXT,
  created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ
);
CREATE INDEX idx_applications_status ON applications(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_applications_agent  ON applications(agent_id) WHERE deleted_at IS NULL;

CREATE TABLE application_status_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status     TEXT,
  to_status       TEXT NOT NULL,
  changed_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_app_history_app ON application_status_history(application_id, created_at);


-- =====================================================================
-- 8. ATTENDANCE  (manual now; ZKTeco sync tables ready for later)
-- =====================================================================
CREATE TABLE attendance_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date       DATE NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('Present', 'Late', 'Absent', 'Leave')),
  check_in        TIME,
  check_out       TIME,
  -- check_out earlier than check_in = night shift ending the next day
  -- (21:00 -> 06:00 = 9h), same rule as the frontend.
  worked_minutes  INT GENERATED ALWAYS AS (
                    CASE WHEN check_in IS NOT NULL AND check_out IS NOT NULL
                         THEN ((EXTRACT(EPOCH FROM (check_out - check_in)) / 60)::INT + 1440) % 1440
                    END) STORED,
  source          TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'zkteco')),
  remarks         TEXT,
  edited_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, work_date)
);
CREATE INDEX idx_attendance_date ON attendance_records(work_date);

CREATE TABLE attendance_sync_runs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_serial    TEXT,
  status           TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'partial', 'failed')),
  punches_fetched  INT NOT NULL DEFAULT 0,
  punches_new      INT NOT NULL DEFAULT 0,
  error_message    TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at      TIMESTAMPTZ
);

CREATE TABLE attendance_punches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zkteco_user_id  TEXT NOT NULL,
  user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
  punched_at      TIMESTAMPTZ NOT NULL,
  punch_type      TEXT,
  device_serial   TEXT NOT NULL DEFAULT '',
  sync_run_id     UUID REFERENCES attendance_sync_runs(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (device_serial, zkteco_user_id, punched_at)
);


-- =====================================================================
-- 9. DIALPAD CALLS + INTEGRATION WEBHOOK LOG
-- =====================================================================
CREATE TABLE calls (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dialpad_call_id   TEXT UNIQUE,
  user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
  lead_id           UUID REFERENCES leads(id) ON DELETE SET NULL,
  merchant_id       UUID REFERENCES merchants(id) ON DELETE SET NULL,
  direction         TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  from_number       TEXT,
  to_number         TEXT,
  call_state        TEXT,
  started_at        TIMESTAMPTZ NOT NULL,
  ended_at          TIMESTAMPTZ,
  duration_seconds  INT,
  talk_seconds      INT,
  disposition       TEXT,
  recording_url     TEXT,
  raw               JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_calls_user_time ON calls(user_id, started_at DESC);
CREATE INDEX idx_calls_lead      ON calls(lead_id);

CREATE TABLE integration_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           TEXT NOT NULL,
  event_type         TEXT,
  external_event_id  TEXT,
  payload            JSONB NOT NULL,
  received_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at       TIMESTAMPTZ,
  error_message      TEXT,
  UNIQUE (provider, external_event_id)
);


-- =====================================================================
-- 10. TARGETS  (one row per user per month, 4 metrics — like the frontend)
-- =====================================================================
CREATE TABLE targets (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month                 DATE NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  leads_target          INT NOT NULL DEFAULT 0 CHECK (leads_target >= 0),
  leads_achieved        INT NOT NULL DEFAULT 0 CHECK (leads_achieved >= 0),
  merchants_target      INT NOT NULL DEFAULT 0 CHECK (merchants_target >= 0),
  merchants_achieved    INT NOT NULL DEFAULT 0 CHECK (merchants_achieved >= 0),
  deals_target          INT NOT NULL DEFAULT 0 CHECK (deals_target >= 0),
  deals_achieved        INT NOT NULL DEFAULT 0 CHECK (deals_achieved >= 0),
  sales_value_target    NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (sales_value_target >= 0),
  sales_value_achieved  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (sales_value_achieved >= 0),
  remarks               TEXT,
  set_by                UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, month)
);


-- =====================================================================
-- 11. ANNOUNCEMENTS
-- =====================================================================
CREATE TABLE announcements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  message     TEXT NOT NULL,
  is_pinned   BOOLEAN NOT NULL DEFAULT FALSE,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE announcement_reads (
  announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);


-- =====================================================================
-- 12. TEAM CHAT  (one company group + direct messages, like the frontend)
-- =====================================================================
CREATE TABLE chat_channels (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type        TEXT NOT NULL CHECK (type IN ('group', 'direct')),
  key         TEXT NOT NULL UNIQUE,            -- 'group_main' or 'personal_<uuid>_<uuid>' (sorted ids, like the frontend)
  name        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO chat_channels (type, key, name) VALUES ('group', 'group_main', 'Team Chat');

CREATE TABLE chat_messages (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel_id  UUID NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  sender_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  edited_at   TIMESTAMPTZ,
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chat_messages_channel ON chat_messages(channel_id, id DESC);

CREATE TABLE chat_members (
  channel_id            UUID NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id  BIGINT,
  joined_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX idx_chat_members_user ON chat_members(user_id);


-- =====================================================================
-- 13. SETTINGS + AUDIT LOG
-- =====================================================================
-- Keys match the frontend settings form field names.
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO settings (key, value) VALUES
  ('companyName',   '"PinnaPay"'),
  ('contactEmail',  '""'),
  ('contactPhone',  '""'),
  ('timezone',      '"America/Los_Angeles"'),
  ('currency',      '"USD"'),
  ('refresh',       '"manual"'),
  ('notifications', 'true'),
  ('compact',       'false');

CREATE TABLE audit_logs (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  action       TEXT NOT NULL,                  -- 'lead.update', 'auth.login', ...
  entity_type  TEXT,
  entity_id    TEXT,
  old_data     JSONB,
  new_data     JSONB,
  ip_address   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_user   ON audit_logs(user_id, created_at DESC);


-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'device_models', 'leads', 'merchants', 'device_allocations',
    'applications', 'attendance_records', 'targets', 'announcements'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%1$s_updated_at BEFORE UPDATE ON %1$I
         FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;

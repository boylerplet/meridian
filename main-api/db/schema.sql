-- ═══════════════════════════════════════════════════════════════════════════
-- main-api's own tables — same Postgres instance as postgres/schema.sql
-- (bind-mounted as a second docker-entrypoint-initdb.d file, applied
-- alongside it on first init of that volume), but a separate file to keep
-- ownership clean: postgres/schema.sql stays internal-portal-owned, this file
-- is main-api-owned. Real UUID FKs to tenants/devices/machine_types/users are
-- valid and used throughout, since it's the same DB instance.
--
-- Nothing in the alarm evaluation engine writes to `alarms` yet (deferred,
-- last build step) — rows come from manual seed/testing until it exists.
-- Real Blast Furnace batch detection is similarly deferred (no batch-boundary
-- signal exists in mock-data-generator yet) — its BatchDetector extension is
-- a registered no-op, not an omission.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Missing indexes on existing postgres/schema.sql tables ──────────────────
-- Postgres doesn't auto-index FK columns. These are hit by nearly every
-- scoped query this API runs (device list per site, alarms/process-runs
-- joined through devices, etc.) — added here rather than editing
-- postgres/schema.sql, which stays internal-portal's file.
CREATE INDEX idx_devices_site ON devices (site_id);
CREATE INDEX idx_devices_tenant ON devices (tenant_id);
CREATE INDEX idx_devices_machine_type ON devices (machine_type_id);
CREATE INDEX idx_sites_region ON sites (region_id);
CREATE INDEX idx_sites_tenant ON sites (tenant_id);

-- ─── alarm_rules ───────────────────────────────────────────────────────────
-- Global, Glance-authored (no per-tenant override in V1, per
-- memory-bank/frontend-requirements.md) — not tenant-scoped.
CREATE TABLE alarm_rules (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    machine_type_id   UUID NOT NULL REFERENCES machine_types(id),
    metric_id         TEXT NOT NULL,
    condition         TEXT NOT NULL CHECK (condition IN ('gt', 'gte', 'lt', 'lte', 'eq')),
    threshold         DOUBLE PRECISION NOT NULL,
    sustained_seconds INTEGER NOT NULL DEFAULT 0,   -- 0 = fires on first breaching sample
    severity          TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    message_template  TEXT NOT NULL,
    enabled           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at    TIMESTAMPTZ
);

CREATE INDEX idx_alarm_rules_machine_type ON alarm_rules (machine_type_id) WHERE deactivated_at IS NULL;

-- ─── alarms ────────────────────────────────────────────────────────────────
CREATE TABLE alarms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    device_id       UUID NOT NULL,
    alarm_rule_id   UUID NOT NULL REFERENCES alarm_rules(id),
    severity        TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
    message         TEXT NOT NULL,
    triggered_at    TIMESTAMPTZ NOT NULL,
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID REFERENCES users(id),
    resolved_at     TIMESTAMPTZ,
    resolved_by     UUID REFERENCES users(id),
    metric_snapshot JSONB NOT NULL,                  -- value(s) at trigger time, for the alarm detail modal
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (device_id, tenant_id) REFERENCES devices (id, tenant_id)
);

-- device-scoped alarm feed
CREATE INDEX idx_alarms_device_triggered ON alarms (device_id, triggered_at DESC);
-- tenant-wide list (status/severity filter bar on the Alarms page)
CREATE INDEX idx_alarms_tenant_status_triggered ON alarms (tenant_id, status, triggered_at DESC);
-- global critical-alarm banner: "any Critical open anywhere in scope" poll
CREATE INDEX idx_alarms_open_critical ON alarms (tenant_id, severity) WHERE status = 'open';

-- ─── process_runs ──────────────────────────────────────────────────────────
CREATE TABLE process_runs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    device_id       UUID NOT NULL,
    machine_type_id UUID NOT NULL REFERENCES machine_types(id),
    status          TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
    started_at      TIMESTAMPTZ NOT NULL,
    ended_at        TIMESTAMPTZ,
    operator        TEXT,                              -- no telemetry source; nullable, annotated via PATCH later
    details         JSONB NOT NULL DEFAULT '{}'::jsonb, -- type-specific fields, validated app-side per machine type
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (device_id, tenant_id) REFERENCES devices (id, tenant_id),
    CHECK (status = 'in_progress' OR ended_at IS NOT NULL)
);

-- enforces "at most one open run per device" at the DB level, and doubles as
-- the batch detector's "does this device already have an open run" lookup
CREATE UNIQUE INDEX idx_process_runs_one_open_per_device ON process_runs (device_id) WHERE status = 'in_progress';
-- device-scoped list (device dashboard)
CREATE INDEX idx_process_runs_device_started ON process_runs (device_id, started_at DESC);
-- tenant-wide list (Process Runs page)
CREATE INDEX idx_process_runs_tenant_started ON process_runs (tenant_id, started_at DESC);

-- ─── audit_log ─────────────────────────────────────────────────────────────
-- Append-only. Written only by main-api's ReportsModule (CSV exports) and
-- alarm ack/resolve actions.
CREATE TABLE audit_log (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID NOT NULL REFERENCES tenants(id),
    user_id    UUID NOT NULL REFERENCES users(id),
    action     TEXT NOT NULL,
    scope_type TEXT NOT NULL CHECK (scope_type IN ('tenant', 'region', 'site', 'device')),
    scope_id   UUID NOT NULL,   -- polymorphic by scope_type — no single FK possible, app-enforced
    row_count  INTEGER,         -- e.g. exported telemetry rows; NULL for non-export actions
    metadata   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_tenant_created ON audit_log (tenant_id, created_at DESC);
CREATE INDEX idx_audit_log_user_created ON audit_log (user_id, created_at DESC);

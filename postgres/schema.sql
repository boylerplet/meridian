-- ═══════════════════════════════════════════════════════════════════════════
-- Meridian Relational Schema (Postgres)
--
-- Tenants, org hierarchy (Tenant -> Region -> Site -> Device), machine-type
-- metric definitions, and users/roles/grants.
--
-- Runs on a dedicated Postgres instance, separate from TimescaleDB (see
-- telemetry-consumer/db/schema.sql) — telemetry write load must never
-- contend with dashboard/auth reads on the same instance.
--
-- Ownership:
--   - Written by the internal onboarding portal (internal-portal/ — Fastify
--     backend + Vite/React frontend) — the only service with write access
--     to this DB.
--   - Read by data-ingestion-pipeline (Python) via a registry-read HTTP
--     endpoint the onboarding portal exposes — the ingestion pipeline never
--     connects to this DB directly (see device_registry_client.py).
--   - Read by the main website API (TS/Node, framework TBD) for
--     auth/authorization + hierarchy browsing at runtime — deferred, final
--     build step, not implemented yet.
--
-- Two different kinds of "user" live in this schema, deliberately kept apart:
--   - `users`/`user_grants` below — END-CLIENT accounts on the main website.
--     Real credentials (passwords) live in the external IdP
--     (Keycloak/Authentik); these tables only map an IdP subject to a
--     tenant + role + resource grants — no password column.
--   - `portal_users` — Glance staff accounts for THIS internal tool only.
--     Plain username/password (bcrypt hash), no SSO, no external IdP — see
--     that table below.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "pgcrypto";  -- gen_random_uuid()

-- ─── Tenancy & Org Hierarchy ─────────────────────────────────────────────────
-- Tenant -> Region -> Site -> Device. Region is optional per client — Site is
-- the only level every client ships in V1 (see memory-bank/frontend-requirements.md).
-- Composite (id, tenant_id) unique constraints + composite FKs below exist so
-- the DB itself enforces "a site's region belongs to the same tenant" etc. —
-- cross-tenant linkage is a schema-level impossibility, not just an app check.

CREATE TABLE tenants (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name           TEXT NOT NULL,
    slug           TEXT NOT NULL UNIQUE,      -- URL-safe identifier; also used by Platform Admin tenant-switching
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at TIMESTAMPTZ                -- soft delete; NULL = active
);

CREATE TABLE regions (
    id             UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id      UUID NOT NULL REFERENCES tenants(id),
    name           TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at TIMESTAMPTZ,
    PRIMARY KEY (id),
    UNIQUE (id, tenant_id),                   -- lets sites FK on (region_id, tenant_id)
    UNIQUE (tenant_id, name)
);

CREATE TABLE sites (
    id             UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id      UUID NOT NULL REFERENCES tenants(id),
    region_id      UUID,                       -- nullable: a site doesn't require a region
    name           TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at TIMESTAMPTZ,
    PRIMARY KEY (id),
    UNIQUE (id, tenant_id),                    -- lets devices FK on (site_id, tenant_id)
    UNIQUE (tenant_id, name),
    FOREIGN KEY (region_id, tenant_id) REFERENCES regions(id, tenant_id)
);

-- ─── Machine Types & Metric Definitions ──────────────────────────────────────
-- Global reference data, not tenant-scoped — a Tea Withering machine has the
-- same metrics regardless of which client owns it. This is the full source of
-- truth for both the ingestion pipeline's metric_ranges (unit/min/max) AND
-- mock-data-generator's simulation shape (kind/nominal/variance/group/edge/
-- trend_from/trend_to/noise) — both are served together over GET /api/registry
-- so a device onboarded here starts emitting telemetry with no local config
-- file anywhere. batch_cycle_ticks is the shared cycle length (in ticks) used
-- by every cycle_edge/cycle_trend metric on a machine type — required exactly
-- when such a metric exists, enforced at the API layer (mirrors
-- mock-data-generator's old config_loader.py validation, now against DB rows
-- instead of YAML).

CREATE TABLE machine_types (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key               TEXT NOT NULL UNIQUE,    -- e.g. "tea_withering" — matches the machine_type key on the wire
    name              TEXT NOT NULL,
    batch_cycle_ticks INTEGER CHECK (batch_cycle_ticks IS NULL OR batch_cycle_ticks >= 2)
);

-- kind-specific required fields are enforced by machine_type_metrics_kind_fields_check
-- below — the same per-kind rules mock-data-generator's config_loader.py used to
-- enforce against YAML (analog needs nominal/variance, state needs group_name,
-- cycle_edge needs edge, cycle_trend needs trend_from/trend_to). trend_from/
-- trend_to are TEXT because each endpoint is either a literal number or another
-- metric's id (dynamic reference) — parsed at read time (see registry.ts).
CREATE TABLE machine_type_metrics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    machine_type_id UUID NOT NULL REFERENCES machine_types(id),
    metric_id       TEXT NOT NULL,             -- e.g. "current_moisture_pct"
    kind            TEXT NOT NULL DEFAULT 'analog' CHECK (kind IN ('analog', 'state', 'cycle_edge', 'cycle_trend')),
    unit            TEXT NOT NULL,
    min             DOUBLE PRECISION NOT NULL,
    max             DOUBLE PRECISION NOT NULL,
    nominal         DOUBLE PRECISION,          -- required when kind = 'analog'
    variance        DOUBLE PRECISION,          -- required when kind = 'analog'
    group_name      TEXT,                      -- required when kind = 'state' (mutual-exclusion group)
    edge            TEXT CHECK (edge IS NULL OR edge IN ('start', 'end')),  -- required when kind = 'cycle_edge'
    trend_from      TEXT,                      -- required when kind = 'cycle_trend'
    trend_to        TEXT,                      -- required when kind = 'cycle_trend'
    noise           DOUBLE PRECISION NOT NULL DEFAULT 0.0,  -- only meaningful for cycle_trend, harmless elsewhere
    UNIQUE (machine_type_id, metric_id),
    CHECK (min < max),
    CONSTRAINT machine_type_metrics_kind_fields_check CHECK (
        (kind = 'analog' AND nominal IS NOT NULL AND variance IS NOT NULL)
        OR (kind = 'state' AND group_name IS NOT NULL)
        OR (kind = 'cycle_edge' AND edge IS NOT NULL)
        OR (kind = 'cycle_trend' AND trend_from IS NOT NULL AND trend_to IS NOT NULL)
    )
);

-- ─── Devices ──────────────────────────────────────────────────────────────────

CREATE TABLE devices (
    id               UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id        UUID NOT NULL REFERENCES tenants(id),
    site_id          UUID NOT NULL,
    node_id          TEXT NOT NULL UNIQUE,      -- Anedya/mock node id (wire "node" field) — globally unique
    machine_type_id  UUID NOT NULL REFERENCES machine_types(id),
    name             TEXT NOT NULL,
    interval_seconds INTEGER NOT NULL DEFAULT 60,
    enabled          BOOLEAN NOT NULL DEFAULT TRUE,   -- central on/off switch for data collection
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at   TIMESTAMPTZ,
    PRIMARY KEY (id),
    UNIQUE (id, tenant_id),
    FOREIGN KEY (site_id, tenant_id) REFERENCES sites(id, tenant_id)
);

-- ─── Users, Roles, Grants ─────────────────────────────────────────────────────
-- 5 roles, resource-reachability model (frontend-requirements.md): a user's
-- access is the union of their grants, not a fixed hierarchy level.

CREATE TYPE user_role AS ENUM ('platform_admin', 'org_admin', 'regional_manager', 'site_manager', 'operator');

CREATE TABLE users (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idp_subject    TEXT NOT NULL UNIQUE,        -- Keycloak/Authentik "sub" claim
    tenant_id      UUID REFERENCES tenants(id), -- NULL only for platform_admin (cross-tenant)
    email          TEXT NOT NULL,               -- cached from IdP for display; IdP remains the source of truth
    display_name   TEXT NOT NULL,
    role           user_role NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deactivated_at TIMESTAMPTZ,
    CHECK (role = 'platform_admin' OR tenant_id IS NOT NULL)
);

CREATE INDEX idx_users_tenant ON users (tenant_id);

-- One row per resource a user can reach. Org Admin gets one tenant-scope row
-- (whole org); Regional Manager/Site Manager/Operator get one row per region
-- or site they're granted. Exactly one scope column is set per row — real FK
-- integrity per scope type instead of a polymorphic (type, id) pair.
CREATE TABLE user_grants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    tenant_scope_id UUID REFERENCES tenants(id),
    region_scope_id UUID REFERENCES regions(id),
    site_scope_id   UUID REFERENCES sites(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (tenant_scope_id IS NOT NULL)::int +
        (region_scope_id IS NOT NULL)::int +
        (site_scope_id IS NOT NULL)::int = 1
    )
);

CREATE INDEX idx_user_grants_user ON user_grants (user_id);

-- ─── Portal Staff Accounts (internal-portal's own login) ─────────────────────
-- Separate from `users` above — these are Glance staff who operate this
-- admin tool, not end-client accounts. Plain username/password, bcrypt
-- hashed, no SSO. The first row is bootstrapped by the backend on startup
-- from env vars if this table is empty — see internal-portal/backend/src/bootstrapAdmin.ts.

CREATE TABLE portal_users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═══════════════════════════════════════════════════════════════════════════
-- Demo seed data — this IS the source of truth mock-data-generator simulates
-- against (it polls GET /api/registry; there is no local YAML anymore — the
-- old config/machines.yaml + config/machine_types/*.yaml are archived at
-- memory-bank/archive/mock-data-generator-legacy-config/ for reference only).
-- Runs once, automatically, via docker-entrypoint-initdb.d on first `postgres`
-- container start — a fresh `docker compose up` works immediately, no manual
-- seeding required.
--
-- This only runs against a truly empty DB (initdb scripts run once per
-- volume). For re-seeding an existing DB, or local (non-Docker) dev, use
-- `internal-portal/backend/scripts/seed-demo.ts` (`npm run seed`) instead —
-- same data, idempotent, kept in sync with this block by hand.
-- ═══════════════════════════════════════════════════════════════════════════

INSERT INTO tenants (name, slug) VALUES ('Assam Tea Estates Pvt Ltd', 'assam-tea-estates');

INSERT INTO sites (tenant_id, name)
SELECT id, 'Guwahati Factory' FROM tenants WHERE slug = 'assam-tea-estates';

INSERT INTO machine_types (key, name, batch_cycle_ticks) VALUES
    ('tea_withering', 'Tea Withering System', 180),
    ('blast_furnace', 'Blast Furnace', NULL);

INSERT INTO machine_type_metrics (machine_type_id, metric_id, kind, unit, min, max, nominal, variance, group_name, edge, trend_from, trend_to, noise)
SELECT id, v.metric_id, v.kind, v.unit, v.min, v.max, v.nominal, v.variance, v.group_name, v.edge, v.trend_from, v.trend_to, v.noise
FROM machine_types, (VALUES
    -- metric_id,                 kind,          unit,         min,   max,   nominal, variance, group_name,    edge,    trend_from,              trend_to,               noise
    ('initial_moisture_pct',     'analog',      'percent',    70.0,  85.0,  78.0,    0.5,      NULL::text,     NULL::text, NULL::text,             NULL::text,             0.0),
    ('target_moisture_pct',      'analog',      'percent',    55.0,  70.0,  65.0,    0.3,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('current_moisture_pct',     'cycle_trend', 'percent',    0.0,   100.0, NULL,    NULL,     NULL,           NULL,       'initial_moisture_pct', 'target_moisture_pct', 0.3),
    ('loadcell_1',                'cycle_trend', 'grams',      0.0,   250.0, NULL,    NULL,     NULL,           NULL,       '200.0',                '126.0',                3.0),
    ('loadcell_2',                'cycle_trend', 'grams',      0.0,   250.0, NULL,    NULL,     NULL,           NULL,       '195.0',                '123.0',                3.0),
    ('loadcell_3',                'cycle_trend', 'grams',      0.0,   250.0, NULL,    NULL,     NULL,           NULL,       '205.0',                '129.0',                3.0),
    ('ambient_dry_bulb_temp_f',   'analog',      'fahrenheit', 55.0,  95.0,  73.0,    1.0,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('ambient_wet_bulb_temp_f',   'analog',      'fahrenheit', 50.0,  85.0,  66.0,    0.8,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('trough_dry_bulb_temp_f',    'analog',      'fahrenheit', 60.0,  100.0, 75.0,    1.0,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('trough_wet_bulb_temp_f',    'analog',      'fahrenheit', 55.0,  90.0,  68.0,    0.8,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('inlet_air_temp_f',          'analog',      'fahrenheit', 65.0,  130.0, 90.0,    1.5,      NULL,           NULL,       NULL,                   NULL,                   0.0),
    ('fan_on_state',              'state',       'bool',       0.0,   1.0,   NULL,    NULL,     'fan_state',    NULL,       NULL,                   NULL,                   0.0),
    ('fan_off_state',             'state',       'bool',       0.0,   1.0,   NULL,    NULL,     'fan_state',    NULL,       NULL,                   NULL,                   0.0),
    ('fan_reverse_state',         'state',       'bool',       0.0,   1.0,   NULL,    NULL,     'fan_state',    NULL,       NULL,                   NULL,                   0.0),
    ('flame_on_state',            'state',       'bool',       0.0,   1.0,   NULL,    NULL,     'flame_state',  NULL,       NULL,                   NULL,                   0.0),
    ('flame_off_state',           'state',       'bool',       0.0,   1.0,   NULL,    NULL,     'flame_state',  NULL,       NULL,                   NULL,                   0.0),
    ('recipe_start',              'cycle_edge',  'bool',       0.0,   1.0,   NULL,    NULL,     NULL,           'start',    NULL,                   NULL,                   0.0),
    ('recipe_end',                'cycle_edge',  'bool',       0.0,   1.0,   NULL,    NULL,     NULL,           'end',      NULL,                   NULL,                   0.0)
) AS v(metric_id, kind, unit, min, max, nominal, variance, group_name, edge, trend_from, trend_to, noise)
WHERE machine_types.key = 'tea_withering';

INSERT INTO machine_type_metrics (machine_type_id, metric_id, kind, unit, min, max, nominal, variance)
SELECT id, v.metric_id, 'analog', v.unit, v.min, v.max, v.nominal, v.variance
FROM machine_types, (VALUES
    ('zone1_temp',        'celsius',                800.0,  1600.0, 1250.0, 15.0),
    ('zone2_temp',        'celsius',                800.0,  1600.0, 1300.0, 15.0),
    ('zone3_temp',        'celsius',                800.0,  1600.0, 1200.0, 15.0),
    ('fuel_flow',         'cubic_meters_per_hour',  0.0,    500.0,  280.0,  5.0),
    ('air_pressure',      'kpa',                    0.0,    300.0,  180.0,  3.0),
    ('exhaust_temp',      'celsius',                100.0,  800.0,  420.0,  10.0),
    ('slag_rate',         'kg_per_hour',            0.0,    1000.0, 450.0,  8.0),
    ('iron_output_temp',  'celsius',                1000.0, 1600.0, 1480.0, 10.0),
    ('oxygen_enrichment', 'percent',                0.0,    40.0,   22.0,   0.5),
    ('burden_weight',     'kg',                     0.0,    5000.0, 3200.0, 20.0)
) AS v(metric_id, unit, min, max, nominal, variance)
WHERE machine_types.key = 'blast_furnace';

INSERT INTO devices (tenant_id, site_id, node_id, machine_type_id, name, interval_seconds, enabled)
SELECT t.id, s.id, v.node_id, mt.id, v.name, v.interval_seconds, true
FROM (VALUES
    ('tea-withering-001', 'Tea Withering Unit 1',  'tea_withering', 60),
    ('tea-withering-002', 'Tea Withering Unit 2',  'tea_withering', 60),
    ('blast-furnace-001', 'Blast Furnace Unit 1',  'blast_furnace', 30),
    ('blast-furnace-002', 'Blast Furnace Unit 2',  'blast_furnace', 30)
) AS v(node_id, name, machine_type, interval_seconds)
JOIN machine_types mt ON mt.key = v.machine_type
CROSS JOIN (SELECT id FROM tenants WHERE slug = 'assam-tea-estates') t
CROSS JOIN (SELECT id FROM sites WHERE name = 'Guwahati Factory') s;

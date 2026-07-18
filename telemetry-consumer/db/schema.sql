-- Meridian Telemetry Consumer — TimescaleDB schema
--
-- One row per (device, metric, timestamp) reading — long/narrow format.
-- Same schema for every machine type; metric differences live in `metric_id`
-- values, not columns, per Meridian's universal data model (CLAUDE.md).
--
-- tenant_id/device_id are TEXT (not UUID) because the V1 mock device
-- registry produces plain strings like "dev-00000001", not real UUIDs.
-- Switch to UUID once real device onboarding assigns them.
--
-- Runs on a dedicated TimescaleDB instance, separate from the relational
-- Postgres DB (tenants/devices/users) planned for the API-layer step —
-- keeps telemetry write load from contending with dashboard/auth reads.

CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS telemetry (
    time        TIMESTAMPTZ      NOT NULL,
    tenant_id   TEXT             NOT NULL,
    device_id   TEXT             NOT NULL,
    node_id     TEXT             NOT NULL,
    batch_id    TEXT,
    metric_id   TEXT             NOT NULL,
    value       DOUBLE PRECISION,            -- NULL = missing metric (never zero-filled)
    flagged     BOOLEAN          NOT NULL DEFAULT FALSE
);

SELECT create_hypertable('telemetry', by_range('time'), if_not_exists => TRUE);

-- Dashboard query pattern: "metric X for device Y over a time range"
CREATE INDEX IF NOT EXISTS idx_telemetry_device_metric_time
    ON telemetry (device_id, metric_id, time DESC);

-- Tenant-scoped queries (multi-tenancy guard filters by tenant_id on every query)
CREATE INDEX IF NOT EXISTS idx_telemetry_tenant_time
    ON telemetry (tenant_id, time DESC);

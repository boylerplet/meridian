// DI tokens for the two separate Postgres pools this service reads from.
// Kept as distinct tokens (not a single "the db") so every injection site is
// explicit about which database it's talking to — PLATFORM_DB_POOL for the
// relational org-hierarchy/alarms/process-runs DB, TIMESCALE_DB_POOL for the
// telemetry hypertable. Both are swappable with fake-pool doubles in tests.
export const PLATFORM_DB_POOL = Symbol('PLATFORM_DB_POOL');
export const TIMESCALE_DB_POOL = Symbol('TIMESCALE_DB_POOL');

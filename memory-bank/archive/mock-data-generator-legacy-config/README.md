# Archived — mock-data-generator's old YAML config

These files (`machines.yaml`, `machine_types/*.yaml`) used to be
mock-data-generator's live source of truth for which machines to simulate and
their metric shape. As of 2026-07-17 they're retired: mock-data-generator now
polls the internal onboarding portal's `GET /api/registry` (same endpoint
data-ingestion-pipeline already used) and gets everything — device instances
*and* full per-metric simulation params (kind/nominal/variance/group/edge/
trend_from/trend_to/noise/batch_cycle_ticks) — from the relational Postgres DB
(`postgres/schema.sql`, `machine_types`/`machine_type_metrics` tables).

Why: onboarding a device only in the portal (e.g. `tea-withering-003`) used to
get picked up by data-ingestion-pipeline's registry poll (so its logs said
"registry changed — added"), but mock-data-generator had no idea the device
existed — it only ever emitted node_ids hardcoded in `machines.yaml`, loaded
once at startup with no reload. Telemetry for any DB-onboarded device that
wasn't also hand-added to this YAML was silently never generated.

Kept here purely as historical reference for the exact simulation values
(nominal/variance/trend endpoints/etc.) that were seeded into Postgres to
reproduce the same demo behavior — see `postgres/schema.sql`'s seed INSERTs
and `internal-portal/backend/scripts/seed-demo.ts`. Not read by any running
code.

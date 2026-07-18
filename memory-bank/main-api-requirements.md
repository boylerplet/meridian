# Main Website API Layer — Finalized Requirements (pre-build)

Status: **Requirements finalized, not yet built.** This is build-order item 10 in `progress.md`, pulled forward ahead of the Alarm Engine (item 8) per explicit user instruction 2026-07-15 — the API is being designed *with* alarms/batch-detection in mind, but the alarm **evaluation engine** itself (threshold checking, alarm creation) is deliberately the last piece implemented. Everything below was decided through a Q&A pass before any code was written; a future session should implement against this doc rather than re-deriving these decisions.

Last updated: 2026-07-15

## What this service is

The multi-tenant REST API serving the client-facing Meridian dashboard (frontend: `client/` mock today, real Vite/React rebuild per `frontend-requirements.md` later — a separate deliverable from this API). Reads both existing databases; writes to neither of their existing tables, only to new tables it owns.

- **Relational Postgres** (`postgres/schema.sql`) — read-only against `tenants`/`regions`/`sites`/`devices`/`machine_types`/`machine_type_metrics`/`users`/`user_grants`. Owned by `internal-portal`; this API never writes to those tables.
- **TimescaleDB** (`telemetry-consumer/db/schema.sql`) — read-only against the `telemetry` hypertable. Owned by `telemetry-consumer`.
- **New tables this API owns** (see "New Schema" below) — live in the **relational Postgres** instance, not Timescale. This API is the only writer of these.

## Stack

- **Framework: NestJS.** Its module/DI/guard system maps directly onto "add a machine-type module" and "resource guards" — this is the exact shape Nest is built for, not a generic default pick.
- **DB access: raw SQL via `pg`**, matching `internal-portal`'s existing convention exactly (including its fake-`Pool`-double testing pattern). Deliberately not an ORM — composite-FK tenant-scoped queries and Timescale-specific functions (`time_bucket`, hypertable functions) fight ORMs more than they help.
- **Testing: same as `internal-portal`** — Vitest + fake `pg.Pool` double, no real DB in the automated suite. (Manual real-DB verification before shipping, same discipline `internal-portal` used, still applies.)
- **Deployment:** single NestJS app, one more service in `docker-compose.yml`, matching the single-VM V1 shape. Internal modularity via Nest modules, not separate physical services.

## Auth — stubbed now, real IdP later

Real end-client auth is Keycloak/Authentik (OIDC) per `frontend-requirements.md`, but that's **not** built this round. Instead:

- Define an `AuthTokenVerifier` interface. Ship a `StubTokenVerifier` that verifies a locally-signed JWT carrying `{ sub, tenant_id, role }` — the same claim shape a real OIDC token would deliver via `idp_subject`/tenant mapping.
- Every guard and route is written against the interface, never the concrete verifier. Swapping in a real `OidcTokenVerifier` later touches one class, same pattern as `data-ingestion-pipeline`'s `DeviceRegistryClient._fetch_raw` swap.
- Deferred to the real-IdP pass: claim-name specifics, refresh-token rotation, the session-expiry-modal UX already flagged as open in `frontend-requirements.md`.
- `users`/`user_grants` tables already exist (`postgres/schema.sql`) and already model exactly what's needed (`idp_subject` → tenant + role + resource grants) — no schema change needed for auth itself, only the verifier is stubbed.

## Multi-tenancy guard

A `TenancyGuard` (Nest guard, applied globally except health/auth routes) that:
1. Resolves the caller's `user_grants` rows (tenant/region/site scope).
2. For every route touching a specific resource (site, device, alarm, process run), checks the resource's `tenant_id` **and** that it falls within the caller's granted region/site scope — not tenant match alone, per the existing `frontend-requirements.md` requirement that a Site Manager can't reach a sibling site in the same tenant.
3. `platform_admin` bypasses tenant scoping (cross-tenant read), everything else is scoped.

## Modularity model — how "add a machine type" actually works

Most of what a machine type needs is already generic and DB-driven (raw telemetry, metric list/ranges via `machine_type_metrics`) — that part needs **zero code** for a new type today. A machine type only needs backend code where its logic is genuinely bespoke:

- KPI formulas (e.g. Tea Withering's "Batch Quality Score" vs Blast Furnace's "Fuel Efficiency")
- Process-run shape specifics (handled generically now via the JSONB `details` column, see below — may still want a small per-type validator)
- Batch-detection strategy (see below — genuinely different per type)
- Dashboard/chart config (see below)

Mechanism: a `MachineTypeRegistry` that machine-type extension modules register against at startup, keyed by `machine_types.key` (e.g. `tea_withering`). Each registered extension implements whatever subset of these interfaces it needs:
- `KpiProvider` — compute KPI block values for a device/site
- `BatchDetector` — watch telemetry, open/close process runs (see below)
- `DashboardConfigProvider` — describe chart/KPI layout (see below)

A machine type with **no** registered extension still works for raw telemetry/metric-list endpoints — it just has no KPIs/batch detection/custom dashboard config until someone adds one. Onboarding a new *simple* machine type (metrics only, no custom logic) stays a pure `internal-portal` DB operation, exactly like today.

## New schema (owned by this API, lives in relational Postgres)

Sketch, not final DDL — confirm exact columns during implementation.

**`alarm_rules`** — global, Glance-authored (per `frontend-requirements.md`: "rules authored by Glance Studios in V1", no per-tenant override in V1).
- `id`, `machine_type_id` (FK), `metric_id`, `condition` (e.g. `gt`/`lt`), `threshold`, `sustained_seconds` (duration before firing, not instant-single-sample), `severity`, `message_template`

**`alarms`** — mutable lifecycle, relational (not Timescale) per the storage decision: needs joins to device/site/tenant for scoping, low volume vs. telemetry, ack/resolve is a CRUD workflow.
- `id`, `tenant_id`, `device_id`, `alarm_rule_id`, `severity`, `status` (`open`/`acknowledged`/`resolved`), `message`, `triggered_at`, `acknowledged_at`, `acknowledged_by`, `resolved_at`, `metric_snapshot` (JSONB — value at trigger time, for the alarm detail modal's "Telemetry Snapshot at Trigger")

Nothing writes new rows into `alarms` yet in this pass — the evaluation engine (last build step) is the only intended writer once it exists. Schema + read/ack/resolve endpoints exist now so the frontend and the future engine both have a stable contract; rows can be seeded manually for testing meanwhile.

**`process_runs`** — mutable (in-progress → completed), relational.
- `id`, `tenant_id`, `device_id`, `machine_type_id`, `status` (`in_progress`/`completed`), `started_at`, `ended_at`, `operator`, `details` (**JSONB** — type-specific fields: `{ recipe, quality_score }` for Tea Withering, `{ iron_output_kg }` for Blast Furnace). New machine type's batch shape needs zero migration — validated in the app layer per type, not enforced by the DB.

**`dashboard_configs`** (or similar — exact shape TBD at implementation) — per-machine-type chart/KPI layout definitions, API-served so a new machine type's dashboard shows up without a frontend redeploy. Likely: KPI block definitions (label, computed-value source), chart definitions (metric ids, chart type, grouping). Fits the same "config over code" philosophy as `machine_type_metrics`.

## Batch detection — built now, not deferred (unlike alarm evaluation)

A background job/worker (within this same NestJS app) that watches telemetry and opens/closes `process_runs` rows automatically. Implemented as a `BatchDetector` extension per the modularity model above, not a monolithic detector:

- **Tea Withering: real implementation now.** `mock-data-generator`'s `CycleDriver` already emits explicit `recipe_start`/`recipe_end` boolean pulses (per `progress.md`'s 2026-07-14 rebuild) — the detector watches for these transitions in TimescaleDB and opens/closes the corresponding `process_runs` row.
- **Blast Furnace: stubbed, deferred.** No batch-start/end signal exists anywhere today — none of its metrics (`zone1_temp`, `fuel_flow`, `slag_rate`, etc.) are boundary pulses, only continuous readings. Rather than invent a heuristic now (and likely rework it later), Blast Furnace's `BatchDetector` extension is a no-op until `mock-data-generator` actually defines a real cycle signal for it — a follow-up decision, not answered here.
- **Gas Detection** — continuous-monitoring, not batch-oriented at all per `frontend-requirements.md`; no `BatchDetector` needed (uses Maintenance Windows instead of Process Runs, already noted in that doc).

## Real-time (SSE)

**Deferred entirely, bundled with the alarm engine.** Nothing to push until alarms exist. This pass builds polling-based read endpoints only; SSE gets added when the evaluation engine lands, since that's the first time there's a real event to push.

## Explicitly out of scope this pass

- Alarm evaluation engine itself (threshold checking → writing new `alarms` rows) — last build step, per user instruction.
- Real Keycloak/Authentik integration — stubbed, see Auth above.
- Blast Furnace batch detection — no signal exists yet, see above.
- SSE / real-time push — bundled with the alarm engine later.
- Reports Engine (scheduled aggregated reports) — separate, undesigned component per `progress.md` item 11, unrelated to this API beyond maybe feeding it later.

## Not yet decided — for the actual build/planning session

- Exact endpoint list and build order within this API (org hierarchy reads, telemetry queries + resolution-ladder aggregation via `time_bucket`, KPI endpoints, process-runs CRUD, alarms read/ack, reports CSV export, admin-panel read-only bits). **Resolved** — all built, see `memory-bank/progress.md`'s 2026-07-15 entry.
- ~~Exact `dashboard_configs` shape.~~ **Resolved differently than sketched above (2026-07-17)**: no new DB table. `MachineTypeRegistry.getDashboardConfig(machineTypeId, tenantId?)` resolves a tenant-specific override from a code-based `Record` (`machine-types/tenant-dashboard-overrides.ts`, empty today) before falling back to the existing per-machine-type `DashboardConfigProvider`/generic-metrics fallback. Explicit user decision: genuinely MVP-stage, real per-client customization needs a client conversation first, so keep it code-based and swap for a DB-backed version later rather than build the wrong table now. See `memory-bank/progress.md`'s 2026-07-17 entry.
- Exact NestJS module/folder layout. **Resolved** — see `main-api/src/` itself.

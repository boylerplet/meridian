# CLAUDE.md

## What This Project Is
Meridian = multi-tenant industrial telemetry analytics SaaS by Glance Studios. Ingests machine telemetry from Anedya.io IoT cloud, normalises, stores in TimescaleDB, serves via role-segregated dashboards, alarms, automated reports.

Not IoT platform. Meridian starts after data exists in Anedya cloud. Scope: ingestion, storage, querying, multi-tenancy, alerting, reporting.

## Current Build Status
Six services implemented, all with test suites (217 tests total — mock-data-generator 70, data-ingestion-pipeline 25, telemetry-consumer 24, internal-portal/backend 46, main-api 52; internal-portal/frontend and client-app have none yet — no component-test setup exists for either). `docker-compose.yml` at repo root is the production compose file (redis + mock-data-generator + data-ingestion-pipeline + redisinsight + timescaledb + telemetry-consumer + postgres + internal-portal-backend + internal-portal-frontend + main-api + client-app + adminer). Full chain now wired end-to-end, portal to storage AND portal to simulator: internal onboarding portal (device/tenant onboarding) exposes `GET /api/registry` (polled every 30s), read by **both** `mock-data-generator` (which machines to simulate, and their full metric shape) and `data-ingestion-pipeline` (which node_ids are known, and unit/min/max for range-flagging) → mock-data-generator's WS stream → data-ingestion-pipeline → Redis Stream → telemetry-consumer → TimescaleDB `telemetry` hypertable. There is no local YAML config anywhere in this chain anymore — Postgres (`postgres/schema.sql`) is the single source of truth for device instances and machine-type simulation params alike, which closes off the old "onboard a device in the portal but it never emits telemetry" footgun (mock-data-generator used to only know about machines hardcoded in its own YAML, so a portal-only device was invisible to it even though the pipeline's registry poll saw it fine). Demo tenant/site/devices/machine-types (full sim params included) are baked into `postgres/schema.sql` as `INSERT`s and seeded automatically on first container start (`docker-entrypoint-initdb.d`) — a fresh `docker compose up` needs no manual seed step. `internal-portal/backend`'s `npm run seed` (`scripts/seed-demo.ts`) still exists, idempotent, for re-seeding after a volume wipe or local non-Docker dev. The old YAML files are archived at `memory-bank/archive/mock-data-generator-legacy-config/` for historical reference only — not read by any running code.

**Two separate DB instances, by design** — not one shared Postgres:
- **TimescaleDB** (`timescaledb` service) — telemetry only, written by `telemetry-consumer`.
- **Relational Postgres** (tenants/regions/sites/devices/machine_types/users/grants/portal_users) — schema in `postgres/schema.sql`, `postgres` service in `docker-compose.yml`, requires `PLATFORM_DB_PASSWORD`. Owned exclusively by the internal onboarding portal (`internal-portal/`) — the main website API layer reads it later, but doesn't write to it.

Chosen over a single shared instance because frontend responsiveness is the top priority: heavy telemetry writes must never contend with dashboard/auth reads on the same instance. TimescaleDB is itself a Postgres extension, so this was a real choice, not a given — tradeoff is no cross-DB foreign keys (tenant_id/device_id are plain TEXT columns in `telemetry`, enforced at the application layer, not the DB layer).

## Running the Services

**Via Docker Compose (production-shaped, recommended):**
```bash
docker compose up --build
```

**Directly (each service has own venv, run from within service directory):**

**mock-data-generator** (requires `internal-portal-backend` reachable — it has no local config of its own anymore):
```bash
cd mock-data-generator
pip install -r requirements.txt
REGISTRY_URL=http://localhost:4000/api/registry REGISTRY_API_KEY=... python main.py
# Env overrides: WS_HOST (default 0.0.0.0), WS_PORT (default 8765),
#                REGISTRY_POLL_INTERVAL_SECONDS (default 30), REGISTRY_TIMEOUT_SECONDS (default 5)
# REGISTRY_URL and REGISTRY_API_KEY are required, no defaults — set them even for local dev.
```

**data-ingestion-pipeline** (requires Redis):
```bash
cd data-ingestion-pipeline
pip install -r requirements.txt
python main.py
# Env overrides: WS_URL (default ws://mock-data-generator:8765), REDIS_HOST (default "redis"),
#                CONFIG_PATH, DEVICE_REGISTRY_PATH
```

Local dev: override `WS_URL=ws://localhost:8765` and `REDIS_HOST=localhost`.

**telemetry-consumer** (requires Redis + TimescaleDB):
```bash
cd telemetry-consumer
pip install -r requirements.txt
TIMESCALE_PASSWORD=... python main.py
# Env overrides: REDIS_HOST (default "redis"), TIMESCALE_HOST (default "timescaledb"),
#                CONSUMER_NAME, CONFIG_PATH
# TIMESCALE_PASSWORD is required, no default — set it even for local dev.
```

**internal-portal/backend** (requires Postgres):
```bash
cd internal-portal/backend
npm install
PLATFORM_DB_PASSWORD=... JWT_SECRET=... REGISTRY_API_KEY=... PORTAL_ADMIN_USERNAME=admin PORTAL_ADMIN_PASSWORD=... npm run dev
# Env overrides: PLATFORM_DB_HOST (default "postgres"), PORT (default 4000), FRONTEND_ORIGIN
# All five env vars above are required, no defaults. PORTAL_ADMIN_USERNAME/PASSWORD only
# matter on first run — bootstraps the one portal_users row if the table is empty.
```

**internal-portal/frontend:**
```bash
cd internal-portal/frontend
npm install
VITE_API_BASE_URL=http://localhost:4000 npm run dev   # served at :5173
```

**main-api** (requires Postgres + TimescaleDB):
```bash
cd main-api
npm install
PLATFORM_DB_PASSWORD=... AUTH_JWT_SECRET=... TIMESCALE_DB_PASSWORD=... ENABLE_DEV_LOGIN=true npm run start:dev
# Env overrides: PORT (default 4100), PLATFORM_DB_HOST/TIMESCALE_DB_HOST (default "postgres"/"timescaledb")
# ENABLE_DEV_LOGIN must never be true when NODE_ENV=production — boot fails the zod check if so.
```

**client-app** (the client-facing Meridian dashboard; requires main-api):
```bash
cd client-app
npm install
VITE_API_BASE_URL=http://localhost:4100 npm run dev   # served at :5174 (5173 is internal-portal-frontend)
```
Log in via the dev-login form (email/role/tenantSlug/siteId) — no separate user-creation step, `POST /auth/dev-login` upserts the `users`/`user_grants` row on submit. See `client-app/src/pages/LoginPage.tsx`'s defaults for a working demo-tenant login.

**Tests:**
```bash
cd mock-data-generator && pip install -r requirements-dev.txt && pytest
cd data-ingestion-pipeline && pip install -r requirements-dev.txt && pytest
cd telemetry-consumer && pip install -r requirements-dev.txt && pytest
cd internal-portal/backend && npm install && npx vitest run
cd main-api && npm install && npx vitest run
```

## Services

### `mock-data-generator/` — Python, asyncio
Simulates Anedya.io WebSocket stream. WS server on port 8765. Emits one atomic JSON message per metric per machine per interval tick. **No local config at all** — machine instances and their full simulation shape come from the internal onboarding portal's `GET /api/registry`, live. Onboarding a device or machine type in the portal makes it start emitting within one poll cycle, no restart.

- Entry point: `main.py`
- **Device registry — real HTTP call to the internal onboarding portal**, same endpoint `data-ingestion-pipeline` polls (`core/registry_client.py`'s `SimulatorRegistryClient`), authenticated with the same `X-API-Key` header (`REGISTRY_API_KEY`). Unlike the pipeline (which only needs unit/min/max), this service needs the *full* per-metric shape — `kind`/`nominal`/`variance`/`group`/`edge`/`trend_from`/`trend_to`/`noise` — plus each machine type's `batch_cycle_ticks`, all served by the same response (see `internal-portal/backend/src/routes/registry.ts`).
- **Registry is live, not fetch-once.** `RegistryPoller` re-fetches on `REGISTRY_POLL_INTERVAL_SECONDS` (default 30s) and hands each fresh snapshot to `MachineManager.sync()` (`core/machine_manager.py`), which diffs it against currently-running machines: new devices get a task started, removed/disabled devices get cancelled, changed devices (interval, machine type, or that type's metrics/batch_cycle_ticks) get stopped and restarted fresh. Unchanged machines keep running untouched — their internal random-walk/batch-cycle state isn't reset every poll.
- `core/config_loader.py` now holds only the shared dataclasses (`MetricConfig`, `MachineTypeConfig`, `MachineInstanceConfig`, `GeneratorConfig`) and the per-kind validation logic (`_parse_metric`, `_parse_machine_type`) — these operate on plain dicts and are reused unchanged by `registry_client.py`; there's no more YAML-specific loading code.
- Key classes: `Machine` (emitter), `MachineDataGenerator` (bounded random walk with 5% nominal drift per tick), `WebSocketServer` (fan-out broadcaster), `MachineManager` (starts/stops `Machine` asyncio tasks to match the registry)
- Wire format per message: `{ "node": str, "variable": str, "value": float, "timestamp": int }`
- Internal queue: `Machine` tasks → `asyncio.Queue` → `WebSocketServer._broadcaster`
- The old `config/machines.yaml` + `config/machine_types/*.yaml` are archived at `memory-bank/archive/mock-data-generator-legacy-config/` for historical reference (they document the exact sim values now seeded into Postgres) — not read by any running code.

### `data-ingestion-pipeline/` — Python, asyncio
Connects to Anedya stream (or mock) via WebSocket. Buffers atomic messages per node on its own time window, flushes normalised records to Redis Stream.

- Entry point: `main.py`
- Config: `config/settings.yaml` (no `config/device_registry.yaml` anymore — deleted, see below)
- Pipeline: `ws_client` → `TelemetryBuffer` → `Normaliser` → `RedisWriter`
- Redis Stream key: `meridian:telemetry`
- DLQ key: `meridian:telemetry:dlq` (Redis List — failed XADD writes land here)
- Queue topology in `main.py`: `ws_client → [buffer.ingest()] → flush_queue → normaliser_worker → normalised_queue → RedisWriter`
- **Device registry — real HTTP call to the internal onboarding portal.** `core/device_registry_client.py`'s `DeviceRegistryClient.fetch()` does a real `httpx` `GET` against `internal-portal/backend`'s `GET /api/registry` (devices + their `interval_seconds` + `metric_ranges` in one response), authenticated with a static `X-API-Key` header (`REGISTRY_API_KEY` env var — machine-to-machine auth, not the portal staff's own login). No static dicts, no local YAML file.
- **Registry is live, not fetch-once.** `RegistryPoller` re-fetches on `device_registry.poll_interval_seconds` (default 30s, `main.py`) and updates the same `RegistrySnapshot.devices`/`.intervals`/`.metric_ranges` dict objects **in place** — `TelemetryBuffer`/`Normaliser` hold references to those same dicts from startup, so onboarding/disabling a device in the portal takes effect within one poll cycle, no pipeline restart. A failed poll logs and keeps the last known-good snapshot.
- **Per-node flush interval.** `TelemetryBuffer` flushes each node on its own window (sourced from the registry's `interval_seconds`, falling back to `settings.yaml::buffer.flush_interval_seconds`), checked on a background tick (`buffer.tick_seconds`, default 1s). Not one global timer anymore.

### `telemetry-consumer/` — Python, asyncio
Reads normalised entries from the `meridian:telemetry` Redis Stream (via a consumer group — entries survive a crash, redelivered from the group's pending entries list) and batch-writes them to the TimescaleDB `telemetry` hypertable.

- Entry point: `main.py`
- Config: `config/settings.yaml`
- Pipeline: `TelemetryStreamReader` (XREADGROUP) → `parse_stream_entry` (one row per metric) → `TimescaleWriter` (batch `executemany`)
- Schema: `db/schema.sql` — long/narrow format, one row per `(device, metric, timestamp)`; same schema for every machine type, no per-machine-type tables. Auto-applied via `docker-entrypoint-initdb.d` on first `timescaledb` container start.
- DLQ key: `meridian:telemetry:consumer:dlq` (Redis List) — only for entries that fail to *parse* (poison messages), acked immediately so they aren't redelivered forever. Entries that parse fine but fail to *write* to the DB are deliberately left unacked — Redis Streams redelivers them, so a transient DB outage self-heals with no separate retry mechanism.
- `tenant_id`/`device_id` are `TEXT` in the schema, not `UUID` — the V1 mock device registry produces plain strings (`dev-00000001`), not real UUIDs. Revisit when device onboarding assigns real ones.

### `internal-portal/backend/` — Fastify, TypeScript
Glance-staff-only admin API. Owns the relational Postgres DB (`postgres/schema.sql`) exclusively — the only service with write access to it.

- Entry point: `src/index.ts`
- Two separate auth mechanisms, deliberately not shared:
  - **Staff login** (`portal_users` table) — `POST /api/auth/login`/`logout`/`me`, bcrypt + JWT-in-httpOnly-cookie (`@fastify/jwt`, `@fastify/cookie`). A `requireAuth` preHandler, applied to every route except `/health`, `/api/auth/*`, and `/api/registry`. First admin is bootstrapped from `PORTAL_ADMIN_USERNAME`/`PORTAL_ADMIN_PASSWORD` on startup if `portal_users` is empty.
  - **Registry endpoint auth** (`/api/registry`, for `data-ingestion-pipeline`) — a static `X-API-Key` header checked against `REGISTRY_API_KEY`, not a staff cookie. Machine-to-machine, no browser session involved.
- CRUD routes: tenants, regions, sites, devices (with the `enabled` toggle), machine-types + their per-metric ranges, and the client-facing `users`/`user_grants` tables (main-website user creation, role, tenant/region/site resource grants).
- `GET /api/registry` is polled by **two** Python services now: `data-ingestion-pipeline` (devices + unit/min/max `metric_ranges`) and `mock-data-generator` (the same, plus the full per-metric simulation shape — `kind`/`nominal`/`variance`/`group`/`edge`/`trend_from`/`trend_to`/`noise` — and a `machine_types` map carrying each type's `batch_cycle_ticks`). Only `enabled = true`, non-deactivated devices/sites/tenants are included — a disabled device is simply absent from the response, so each Python service's "unknown node_id → skip + warn" behavior is the on/off switch, no Python-side change needed for either.
- `machine_type_metrics` (`postgres/schema.sql`) is the full source of truth for both consumers — a `machine_type_metrics_kind_fields_check` CHECK constraint (kind-specific required fields: `analog` needs `nominal`/`variance`, `state` needs `group_name`, `cycle_edge` needs `edge`, `cycle_trend` needs `trend_from`/`trend_to`) backstops the same validation `routes/machineTypes.ts` (zod, kind-discriminated) already does on create/update. `trend_from`/`trend_to` are `TEXT` since each endpoint is either a literal number or another metric's id — `routes/registry.ts` converts numeric strings to JSON numbers on the way out, everything else passes through as a string reference.
- Tests: `tests/*.test.ts`, Vitest + Fastify's `.inject()`, fake `pg.Pool` double (`tests/fakePool.ts`) — no real DB in tests.

### `internal-portal/frontend/` — Vite, React, TypeScript
Staff-facing UI for the backend above. `AuthProvider` (`src/context/AuthContext.tsx`) calls `GET /api/auth/me` on load; `RequireAuth` redirects to `/login` if not authenticated. Sidebar (`AppShell.tsx`) with grouped nav (Organizations/Configuration/Users & Access), logged-in username + logout at the bottom.

**No shadcn** (removed — see "Frontend" section below for why and when). Hand-rolled `components/ui/*` — Base UI (`@base-ui/react`, polymorphic `render` prop not `asChild`/Radix `Slot`) still used as the unstyled engine for interactive primitives (`Select`, `DropdownMenu`, `Dialog`, `Avatar`), but every component's markup/tokens are custom, styled off the same dark violet-charcoal design system `client-app` uses (`client/js/theme-config.js`'s palette — `canvas`/`surface`/`ink`/`emerald`/`amber`/`red`/`sky`/`slate`/`violet`, Space Grotesk). Dark-only now — the light/dark toggle (`ModeToggle`/`ThemeProvider`) was removed along with shadcn, not kept inert. Every existing `components/ui/*` file kept its exact exported component names/props during the restyle (`Card`/`CardHeader`/`CardTitle`/`CardContent`, `Table` family, `Button`/`Badge` variant names, etc.) — the swap was markup/styling only, zero page-level logic changes.

### `main-api/` — NestJS, TypeScript
The multi-tenant REST API serving `client-app` (the client-facing dashboard). Reads both existing DBs read-only (relational Postgres via `PLATFORM_DB_POOL`, TimescaleDB via `TIMESCALE_DB_POOL`), owns its own new tables in the relational Postgres instance (`main-api/db/schema.sql`, bind-mounted as a second `docker-entrypoint-initdb.d` file alongside `postgres/schema.sql`).

- Entry point: `src/main.ts`. DB access: raw SQL via `pg`, no ORM — matches `internal-portal/backend`'s convention exactly, including its fake-`pg.Pool`-double testing pattern (Vitest, no real DB in the automated suite).
- **Auth — real DB-backed authorization, stubbed token verification.** `JwtAuthGuard` → `RolesGuard` → `TenancyGuard` global guard chain (registered in that order in `app.module.ts` — cheapest checks first). A verifier (`AuthTokenVerifier` interface, `StubTokenVerifier` implementation) only ever proves a stable subject id (`sub`); tenant/role/grants are *always* re-resolved from `users`/`user_grants` by `idp_subject`, never trusted from token claims — this is what keeps swapping in a real Keycloak/Authentik `OidcTokenVerifier` later a one-class change. `POST /auth/dev-login` mints a stub JWT for any `{email, role, tenantSlug?, regionId?, siteId?}`, find-or-creating the `users`/`user_grants` rows with no password check — hard-disabled outside dev twice over (`env.schema.ts`'s zod `.refine()` fails boot if `ENABLE_DEV_LOGIN=true` and `NODE_ENV=production` together; the route itself 404s if the flag is off at runtime).
- **`TenancyGuard`** resolves a `@ScopedBy('device'|'site'|'region'|'tenant'|'alarm'|'process_run')` route's resource to a tenant/region/site chain and checks it against the caller's `user_grants` (not just tenant_id match — a Site Manager can't reach a sibling site in the same tenant). `platform_admin` bypasses tenant scoping entirely (cross-tenant read).
- **Machine-type modularity**: `MachineTypeRegistry` + explicit-import extension modules (`TeaWitheringModule`, `BlastFurnaceModule`), each registering whichever of `KpiProvider` (computed KPI values), `BatchDetector` (opens/closes `process_runs` from telemetry), `DashboardConfigProvider` (chart/KPI layout) it needs. A machine type with no extension still gets generic telemetry access + an auto-generated dashboard config (every `machine_type_metrics` row → a line chart) — onboarding a simple new type stays a pure `internal-portal` DB operation, zero backend code.
- **Dashboard config is tenant-aware** (added when `client-app` was built): `MachineTypeRegistry.getDashboardConfig(machineTypeId, tenantId?)` resolves in order — a code-registered override keyed by `(tenantSlug, machineTypeKey)` in `machine-types/tenant-dashboard-overrides.ts` (empty `Record` today, deliberately code-based not DB-driven — the real per-client-customizable shape isn't solidified yet, revisit after a real client conversation about what's actually customizable) → the machine type's own `DashboardConfigProvider` default → the generic auto-fallback. Swapping the code-based override map for a DB-backed lookup later is a contained change to this one file.
- **Batch detection built now** (not deferred) for Tea Withering — `mock-data-generator` emits explicit `recipe_start`/`recipe_end` pulses, so `TeaWitheringBatchDetector` (`@nestjs/schedule` cron, every 5 min) does a plain ordered walk to pair them into `process_runs` rows. Blast Furnace's detector is a registered no-op — no cycle-boundary signal exists for it yet.
- **New schema** (`main-api/db/schema.sql`): `alarm_rules` (global, Glance-authored), `alarms` (mutable ack/resolve lifecycle — nothing writes new rows yet, the evaluation engine is the last deliberately-deferred piece), `process_runs` (JSONB `details` for type-specific fields — `{recipe, quality_score}` Tea Withering, `{iron_output_kg}` Blast Furnace), `audit_log` (CSV exports + alarm ack/resolve).
- **Real-time is polling, not SSE** — SSE is explicitly deferred, bundled with the alarm evaluation engine (nothing to push until alarms actually get created).
- Tests: `tests/*.test.ts`, Vitest + `FakePool` double (same pattern as `internal-portal/backend`), 52 tests.

### `client-app/` — Vite, React, TypeScript
The actual client-facing Meridian dashboard (supersedes the stale `client/` static HTML/CSS/JS mock — its design system was ported here, its page composition was the spec, but this is a real app calling the real `main-api`, not a mock with fake data).

- **No shadcn** — same hand-rolled Base UI-backed component library as `internal-portal/frontend` now uses (ported from `client/js/ui.js`/`theme-config.js`'s dark violet-charcoal system), implemented separately per app rather than a shared package (no monorepo/workspace tooling exists in this repo — each app stays a standalone `package.json`, matching the rest of the stack).
- **Bearer-token auth, not cookies** — `lib/api.ts`'s `request()` attaches `Authorization: Bearer <token>` (token in `sessionStorage`), unlike `internal-portal/frontend`'s cookie-session auth. `context/AuthContext.tsx` stores the token from `POST /auth/dev-login` and hydrates the user via `GET /auth/me` on mount. `/login` is a dev-login form — a placeholder for the eventual Keycloak/Authentik OIDC redirect flow, same one-component-swap pattern as `AuthTokenVerifier`.
- **TanStack Query** for all data fetching; alarms/current-KPIs poll (`refetchInterval`, `hooks/useLiveAlarms.ts`) since main-api's SSE is deferred — wrapped in one hook so the eventual SSE swap doesn't touch every page.
- Pages (Phase 1 scope, matching `frontend-requirements.md`'s committed V1): Site Dashboard (`/`), Device Dashboard (`/devices/:id`, Tea Withering/Blast Furnace variants via `widgets/TeaWitheringPanels.tsx`/`BlastFurnacePanels.tsx`), Alarms (`/alarms`), Process Runs + batch comparison (`/process-runs`), Reports (`/reports`), Login. Region/Org dashboards, hierarchy switcher, Admin Panel, Platform Admin/tenant-switching, session-expiry modal, and Gas Detection are **not built this pass** — matches `frontend-requirements.md`'s own "not built this round" list, not a new gap.
- Charts: `components/chart/options.ts` — ECharts option factories (`lineChartOption`, `multiLineChartOption`, `batchCompareChartOption` for the batch-relative-time-axis comparison view, `gaugeChartOption`, etc.) ported from `client/js/charts.js`, same dark theming.
- No test suite yet (matches `internal-portal/frontend`'s existing gap — no component-test setup exists for either React app).

## Cross-Service Coupling (Non-Obvious)

**Machine IDs and intervals no longer need manual sync — this used to be the #1 footgun and is now closed off.** Previously, `mock-data-generator/config/machines.yaml`'s `id`/`interval_seconds` and the portal's `devices.node_id`/`interval_seconds` (Postgres) were two independently hand-edited copies of the same fact — onboard a device in the portal without also hand-adding it to the YAML (or vice versa), and it would either silently never emit telemetry (mock-data-generator didn't know about it) or silently get dropped as unknown (pipeline didn't know about it). Postgres (`postgres/schema.sql`) is now the *only* copy — both `mock-data-generator` and `data-ingestion-pipeline` read the same `devices`/`machine_type_metrics` rows live via `GET /api/registry`, so there's nothing left to drift. `internal-portal/backend/scripts/seed-demo.ts` is still the canonical example of onboarding the default demo devices, just with no second file to keep in sync anymore.

**`node_id` must still be globally unique** (enforced by a DB `UNIQUE` constraint on `devices.node_id`) since it's the wire-level key both Python services key off of — but that's the only real constraint left; everything else about a machine (its type, its metrics' shape, its interval) is read from the one row, not duplicated.

## Adding a New Machine Type (Portal-Only — No Local Config Anywhere)

Everything happens through the internal onboarding portal (UI at `internal-portal/frontend`, or its API) — there is no YAML to hand-edit in `mock-data-generator` anymore:

1. Create a `machine_types` row (`key` = `<type_key>`, e.g. `gas_detection`), setting `batch_cycle_ticks` if any metric below will be `cycle_edge`/`cycle_trend`.
2. Create `machine_type_metrics` rows for every metric, with the full simulation shape, not just unit/min/max: `kind` (`analog`/`state`/`cycle_edge`/`cycle_trend`, default `analog`), and whichever of `nominal`/`variance` (analog), `group` (state), `edge` (cycle_edge), `trend_from`/`trend_to`/`noise` (cycle_trend) that kind requires — see `MachineTypeDetailPage.tsx`'s New Metric form, which exposes exactly this.
3. Create `devices` rows (`node_id`/`interval_seconds`/`machine_type_id`) for each instance.

No Python changes anywhere — `mock-data-generator`'s `RegistryPoller` (`core/registry_client.py`) picks up the new machine type and its devices within one poll cycle (default 30s) and starts simulating them immediately; `data-ingestion-pipeline`'s own `RegistryPoller` does the same for ingestion.

## Infrastructure
- **Redis** — hot cache, session store, alarm state, internal message queue (Redis Streams)
- **TimescaleDB** — primary time-series store. Own dedicated instance (`timescaledb` service), separate from the relational Postgres DB planned for tenants/devices/users — see "Current Build Status" above for why.
- **Docker Compose** — `docker-compose.yml` at repo root: redis, mock-data-generator, data-ingestion-pipeline, telemetry-consumer, timescaledb, redisinsight, adminer, postgres, internal-portal-backend, internal-portal-frontend, main-api, client-app. Single VM deployment V1, no Kubernetes. Requires `TIMESCALE_PASSWORD`, `PLATFORM_DB_PASSWORD`, `PORTAL_JWT_SECRET`, `REGISTRY_API_KEY`, `PORTAL_ADMIN_USERNAME`, `PORTAL_ADMIN_PASSWORD`, `MAIN_API_JWT_SECRET` env vars set — none have defaults (secrets never hardcoded). `main-api`'s `ENABLE_DEV_LOGIN` is hardcoded `"true"` in compose (dev-shaped stack) — never set that in a real deployment.
- `client-app` (client-facing dashboard, port 5174) and `internal-portal-frontend` (staff console, port 5173) are separate nginx-served static builds, both pointed at their respective backends via a `VITE_API_BASE_URL` build arg resolved to `localhost` (browser-side, not the container hostname).
- Switch mock → real Anedya: change `WS_URL` env var only

## Data Model
Universal model for all machines: `Device → Telemetry → Events → Alarms → Process Runs`. Machine-type differences live in config and dashboard components only — not backend or DB schema. Org hierarchy (`Tenant → Region → Site → Device`) now in schema (`postgres/schema.sql`) — Telemetry/Events/Alarms/Process Runs are still TimescaleDB-only, not yet modeled relationally.

## Multi-Tenancy
Relational Postgres (`postgres/schema.sql`), not TimescaleDB — see "Current Build Status". Every scoped table has `tenant_id`; composite FKs (`(id, tenant_id)` on the parent, `(child_id, tenant_id)` on the child) make cross-tenant references a schema-level impossibility for regions/sites/devices, not just an app-level check. Cross-tenant exposure = critical security failure. Middleware-level tenant guard must enforce on every API route once the main website API layer exists (not built yet). Region/Site entities now exist (`user_grants` has `region_scope_id`/`site_scope_id`) — a guard there must enforce resource-scope, not tenant_id alone — see `memory-bank/frontend-requirements.md` for the role/grant model.

## Frontend
Reference input (not a binding spec): `Meridian_Information_Architecture_v1.1.docx` (companion PRD v1.0 not yet available). This is a rough-thoughts doc, not a rulebook. Full detail: `memory-bank/frontend-requirements.md`.
- Hierarchy: `Organisation → Region → Site → Device`. **Site is the only level shipped for every client in V1** (default home); Region/Org are on-demand only — a client's nav renders only the levels actually shipped for them. **Not built this pass** in `client-app` (matches `frontend-requirements.md`'s own scope), so this is still theory, not live behavior, above Site level.
- A Site can host multiple machine types at once — universal KPI shell + per-machine-type sub-sections, not one-type-per-site.
- 5 roles: Platform Admin (Glance staff, cross-tenant read-only support inside Meridian), Org Admin, Regional Manager, Site Manager, Operator.
- Two separate frontend apps, no shared UI/config, **both now built**: `client-app/` (client-facing Meridian dashboard) and `internal-portal/` (Glance-only internal console) that owns **all** org/region/site/device/user write access, including ongoing user management — Meridian's own Admin Panel is read-only (alarm rules, audit log, settings) and isn't built yet either.
- **No shadcn, in either app** — eliminated per explicit user instruction. Both `client-app/frontend` and `internal-portal/frontend` share the same hand-rolled, Base-UI-backed design system ported from `client/`'s mock (`client/js/theme-config.js`'s dark violet-charcoal palette, `client/js/ui.js`'s component patterns) — not a shared npm package (no monorepo tooling exists in this repo), each app has its own copy. This **overrides** `frontend-requirements.md`'s "Tech stack... Tailwind + shadcn/ui" line below, which still describes what was decided before this session's build — see `client-app/` and `internal-portal/frontend/` in Services above for what's actually there.
- **Backend language split:** both the main website's API layer (serving the client dashboard) and the internal console are TypeScript/Node — separate from the Python data-plane services (mock generator, ingestion pipeline, telemetry-consumer), which stay Python.
  - **Internal console — BUILT, `internal-portal/`.** Independent Fastify API (`backend/`) + Vite/React frontend (`frontend/`), not Next.js — Next.js was tried and deliberately dropped (deployment/vendor-lock-in concerns). Owns the relational Postgres DB exclusively. Own basic username/password login (`portal_users` table, bcrypt, JWT-in-httpOnly-cookie) — separate from the Keycloak/Authentik IdP used for main-website end-client accounts. The registry-read HTTP endpoint it exposes (`GET /api/registry`) is polled by both Python data-plane services.
  - **Main website API layer — BUILT, `main-api/`** (see Services above) — this was previously documented here as "the final, deferred build step," pulled forward per explicit user instruction; that line is now stale. Its client-facing frontend, `client-app/`, is also built (see Services above) — Phase 1 scope only (Site-level dashboards; Region/Org/Admin Panel/Platform Admin/session-expiry-modal/Gas Detection deferred, matching `frontend-requirements.md`'s own "not built this round" list).
- 3 machine types: Tea Withering, Blast Furnace (batch-oriented), Gas Detection (continuous-monitoring, safety-critical — new, not yet in `mock-data-generator` config or `client-app`, metrics are placeholder pending PRD TBD-04).
- Tech stack (client-facing app): Vite + React + TypeScript, React Router, TanStack Query, Apache ECharts, hand-rolled Base-UI-backed components (not shadcn — see above), polling today for near-real-time updates (SSE deferred server-side, bundled with the not-yet-built alarm evaluation engine).
- `client/` mock in this repo predates the current IA doc in places (old Org/Zone/Floor/Machine naming still lives in some of its files) but its design system and Site/Device-level page composition were the actual spec `client-app` was built from — see `client-app/` in Services above. `client/` itself stays as-is (stale reference, not part of the running stack, per its own `README.md`), not deleted.

## Key Conventions
- Missing metric values → `None` (never zero-fill)
- Out-of-range values → flagged in `NormalisedRecord.flagged`, value kept — not dropped
- Atomic WS messages buffered per node on that node's own flush window (registry's `interval_seconds`, default fallback 60s), flushed as one `FlushRecord`
- Multiple values same metric in one window → latest wins
- Unknown `node_id` (not in device registry) → silently skipped, logged as warning
- All secrets via env vars — never hardcoded

## Instructions

- Memory about project found @/memory-bank/*.md
- Update @/memory-bank/progress.md when user prompts you `Update progress`, on summarization of where we are, what we have accomplished, and what are the next steps
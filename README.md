# Meridian

Multi-tenant industrial telemetry analytics platform by Glance Studios. Ingests
machine telemetry, normalises it, stores it, and (eventually) serves it via
role-segregated dashboards, alarms, and reports.

This README covers how to actually run everything — services, tests, Docker.
For architecture rationale, cross-service coupling, and design decisions, see
[`CLAUDE.md`](./CLAUDE.md) and [`memory-bank/progress.md`](./memory-bank/progress.md).

## Architecture

```
mock-data-generator --WS--> data-ingestion-pipeline --Redis Stream--> telemetry-consumer --> TimescaleDB
 (simulates Anedya)                |    ^                            (meridian:telemetry)     (telemetry)
                                    |    |
                                    |    +-- polls GET /api/registry every 30s
                                    v    |
                            internal-portal-backend <--> postgres
                          (device/tenant/user onboarding)   (tenants, sites, devices,
                                    ^                         users, machine types)
                                    |
                            internal-portal-frontend
                              (staff admin UI, :5173)
```

Two separate Postgres instances by design — TimescaleDB (telemetry, high write
volume) and a plain relational Postgres (tenants/devices/users, low volume,
must stay responsive for dashboard/auth reads). See `CLAUDE.md` for why.

| Service | Language | Purpose |
|---|---|---|
| `mock-data-generator/` | Python, asyncio | Simulates the Anedya.io WebSocket telemetry stream |
| `data-ingestion-pipeline/` | Python, asyncio | Buffers/normalises telemetry, writes to Redis Stream |
| `telemetry-consumer/` | Python, asyncio | Redis Stream → TimescaleDB `telemetry` hypertable |
| `internal-portal/backend/` | Fastify, TypeScript | Staff-only admin API — tenants/devices/users, owns Postgres |
| `internal-portal/frontend/` | Vite/React, TypeScript | Staff-only admin UI for the backend above |
| `client/` | — | Stale mock predating the current IA doc — not part of the running stack |

## Prerequisites

- **Docker + Docker Compose** (for the recommended path)
- **Python 3.12+** (for running Python services outside Docker)
- **Node 22+** (for running the portal outside Docker)
- **Redis**, **TimescaleDB**, **Postgres** — all provided by Docker Compose; only needed standalone if running everything outside Docker

## Quick Start (Docker Compose — recommended)

1. Copy the env template and fill in real values (all required, none have defaults):

   ```bash
   cp .env.example .env
   # edit .env — set TIMESCALE_PASSWORD, PLATFORM_DB_PASSWORD, PORTAL_JWT_SECRET,
   # REGISTRY_API_KEY, PORTAL_ADMIN_USERNAME, PORTAL_ADMIN_PASSWORD
   ```

2. Build and start everything:

   ```bash
   docker compose up --build
   ```

3. **Demo devices are seeded automatically** on first boot — `postgres/schema.sql`
   inserts the tenant/site/machine-types/devices matching `mock-data-generator`'s
   default config (2× Tea Withering, 2× Blast Furnace) via
   `docker-entrypoint-initdb.d`, so a fresh volume works with no manual step.
   (Before this seed data landed, an empty Postgres → empty `/api/registry`
   response used to crash `data-ingestion-pipeline` on startup — fixed, an
   empty device list is now treated as valid, not a fetch failure.)

   If you ever wipe just the `postgres` volume, or need to re-seed after
   manually deleting devices, re-run it by hand — idempotent, safe to re-run:

   ```bash
   cd internal-portal/backend
   SEED_API_BASE_URL=http://localhost:4000 \
   PORTAL_ADMIN_USERNAME=<same as .env> PORTAL_ADMIN_PASSWORD=<same as .env> \
   npm install && npm run seed
   ```

4. Open things:

   | URL | What |
   |---|---|
   | http://localhost:5173 | Internal portal UI — log in with `PORTAL_ADMIN_USERNAME`/`PORTAL_ADMIN_PASSWORD` |
   | http://localhost:4000/health | Internal portal API health check |
   | http://localhost:5540 | RedisInsight — inspect the `meridian:telemetry` stream |
   | http://localhost:8080 | Adminer — GUI/SQL for both Postgres instances, see below |
   | ws://localhost:8765 | Mock telemetry WebSocket (not browsable, for reference) |

5. Stop everything: `docker compose down` (add `-v` to also wipe the TimescaleDB/Postgres volumes).

### Ports

| Port | Service |
|---|---|
| 6379 | Redis |
| 8765 | mock-data-generator (WebSocket) |
| 5540 | RedisInsight |
| 8080 | Adminer (DB GUI) |
| 5432 | TimescaleDB |
| 5433 | Postgres (relational — 5433 because TimescaleDB already holds 5432) |
| 4000 | internal-portal-backend |
| 5173 | internal-portal-frontend |

### Browsing/querying the databases (Adminer)

No pgAdmin/DBeaver needed — Adminer is already in `docker-compose.yml`, one
lightweight container that can log into either Postgres instance. Open
http://localhost:8080 and log in with:

| Field | Relational Postgres (tenants/devices/users) | TimescaleDB (telemetry) |
|---|---|---|
| System | PostgreSQL | PostgreSQL |
| Server | `postgres` | `timescaledb` |
| Username | `meridian` | `meridian` |
| Password | `PLATFORM_DB_PASSWORD` from `.env` | `TIMESCALE_PASSWORD` from `.env` |
| Database | `meridian` | `meridian` |

From outside Docker (e.g. a native `psql`/GUI client on the host), use
`localhost:5433` for the relational Postgres and `localhost:5432` for
TimescaleDB instead of the service names above — those only resolve inside
the compose network.

## Running Services Individually (local dev, outside Docker)

Each Python service has its own venv; each Node service its own `node_modules`.
Run every command from within the named service directory.

**mock-data-generator** (no external deps):
```bash
cd mock-data-generator
pip install -r requirements.txt
python main.py
# Env overrides: WS_HOST (default 0.0.0.0), WS_PORT (default 8765), CONFIG_DIR
```

**data-ingestion-pipeline** (requires Redis + internal-portal-backend running):
```bash
cd data-ingestion-pipeline
pip install -r requirements.txt
REGISTRY_API_KEY=<same as .env> python main.py
# Env overrides: WS_URL (default ws://mock-data-generator:8765), REDIS_HOST (default "redis"),
#                REGISTRY_URL (default http://internal-portal-backend:4000/api/registry),
#                REGISTRY_POLL_INTERVAL_SECONDS (default 30), CONFIG_PATH
# Local dev: WS_URL=ws://localhost:8765 REDIS_HOST=localhost REGISTRY_URL=http://localhost:4000/api/registry
```

**telemetry-consumer** (requires Redis + TimescaleDB):
```bash
cd telemetry-consumer
pip install -r requirements.txt
TIMESCALE_PASSWORD=<same as .env> python main.py
# Env overrides: REDIS_HOST (default "redis"), TIMESCALE_HOST (default "timescaledb"),
#                CONSUMER_NAME, CONFIG_PATH
# Local dev: REDIS_HOST=localhost TIMESCALE_HOST=localhost
```

**internal-portal/backend** (requires Postgres):
```bash
cd internal-portal/backend
npm install
PLATFORM_DB_PASSWORD=<same as .env> JWT_SECRET=<same as .env> REGISTRY_API_KEY=<same as .env> \
PORTAL_ADMIN_USERNAME=admin PORTAL_ADMIN_PASSWORD=<same as .env> npm run dev
# Env overrides: PLATFORM_DB_HOST (default "postgres"), PORT (default 4000), FRONTEND_ORIGIN
# Local dev: PLATFORM_DB_HOST=localhost PLATFORM_DB_PORT=5433
# PORTAL_ADMIN_USERNAME/PASSWORD only matter on first run — bootstraps the one
# portal_users row if the table is empty.
```

**internal-portal/frontend:**
```bash
cd internal-portal/frontend
npm install
VITE_API_BASE_URL=http://localhost:4000 npm run dev   # served at :5173
```

**Seeding demo data locally** (after internal-portal/backend is running):
```bash
cd internal-portal/backend
SEED_API_BASE_URL=http://localhost:4000 PORTAL_ADMIN_USERNAME=admin PORTAL_ADMIN_PASSWORD=<...> npm run seed
```

## Running Tests

```bash
cd mock-data-generator      && pip install -r requirements-dev.txt && pytest
cd data-ingestion-pipeline  && pip install -r requirements-dev.txt && pytest
cd telemetry-consumer       && pip install -r requirements-dev.txt && pytest
cd internal-portal/backend  && npm install && npx vitest run
```

`internal-portal/frontend` has no test suite yet (no component-test setup).
It's typechecked and built as part of `npm run build`:

```bash
cd internal-portal/frontend
npm install
npx tsc -b --noEmit   # typecheck
npm run build          # production build
```

All tests use fakes/mocks for external dependencies (fake clocks, fake Redis
clients, fake Postgres pools, `httpx.MockTransport`) — no real network or DB
required to run any test suite. 133 tests total as of the last count (47 + 25
+ 24 + 37).

## Configuration Reference

Required env vars for `docker compose up` (all secrets, none have defaults):

| Var | Used by |
|---|---|
| `TIMESCALE_PASSWORD` | `timescaledb`, `telemetry-consumer` |
| `PLATFORM_DB_PASSWORD` | `postgres`, `internal-portal-backend` |
| `PORTAL_JWT_SECRET` | `internal-portal-backend` (staff session signing) |
| `REGISTRY_API_KEY` | `internal-portal-backend`, `data-ingestion-pipeline` (must match on both sides) |
| `PORTAL_ADMIN_USERNAME` / `PORTAL_ADMIN_PASSWORD` | `internal-portal-backend` (first-run bootstrap only) |

Each service's own `config/settings.yaml` (or `config/machines.yaml` for the
mock generator) holds non-secret defaults — connection hosts, intervals,
buffer/poll timing. Env vars override the YAML; see each service's file for
the full set of keys.

## Project Structure

```
mock-data-generator/       # WS telemetry simulator
data-ingestion-pipeline/   # WS → Redis Stream, buffering + normalisation
telemetry-consumer/        # Redis Stream → TimescaleDB
internal-portal/
  backend/                 # Fastify admin API + registry endpoint
  frontend/                # Vite/React admin UI
postgres/schema.sql        # Relational Postgres schema (tenants/devices/users)
client/                    # Stale — predates current IA doc, not wired to anything
memory-bank/               # Project history, decisions, open items
docker-compose.yml         # Full stack
CLAUDE.md                  # AI-agent-oriented architecture/context notes
```

## Adding a New Machine Type

1. Create `mock-data-generator/config/machine_types/<type_key>.yaml` (metrics with `id`/`unit`/`min`/`max`/`nominal`/`variance`).
2. Add instance(s) to `mock-data-generator/config/machines.yaml`.
3. Onboard the machine type + devices through the internal portal (UI or API) — see `internal-portal/backend/scripts/seed-demo.ts` for a scripted example.

No code changes needed in either Python service — see `CLAUDE.md`'s "Adding a New Machine Type" section for the full detail.

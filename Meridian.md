# Project: [Meridian]

**Area:** [IoT Telemetry SaaS] | **Started:** 2026-06-16

> **The Goal:** Multi-tenant industrial telemetry analytics SaaS (Glance Studios). Ingest machine telemetry from Anedya.io, normalise, store in TimescaleDB, serve via role-segregated dashboards, alarms, automated reports. Not an IoT platform — starts after data exists in Anedya cloud.

---

## Architecture

**Pipeline:** `mock-data-generator` (WS server, simulates Anedya) → `data-ingestion-pipeline` (WS client → `TelemetryBuffer` → `Normaliser` → `RedisWriter`) → Redis Stream `meridian:telemetry` → *(nothing built downstream yet)*

**Services:**
- `mock-data-generator/` — Python/asyncio. WS server :8765. Config-driven machine types (`config/machines.yaml` + `config/machine_types/*.yaml`). No code change to add machines/metrics.
- `data-ingestion-pipeline/` — Python/asyncio. Per-node flush buffer (own window per node, sourced from device registry `interval_seconds`). `DeviceRegistryClient` reads `config/device_registry.yaml` shaped like a real HTTP call (mock transport, swap `_fetch_raw` later). Failed writes → `meridian:telemetry:dlq`.

**Infra:** Redis (cache/session/alarm-state/stream queue) · TimescaleDB (primary time-series store, not yet implemented) · Docker Compose (single VM, `docker-compose.yml` at repo root: redis + mock-data-generator + data-ingestion-pipeline + redisinsight) · Postgres (multi-tenant, planned)

**Data model:** `Device → Telemetry → Events → Alarms → Process Runs` (universal, machine-type differences live in config/dashboard only, not schema). Org hierarchy planned: `Organisation → Region → Site → Device` (Site is only tier shipped V1).

**Multi-tenancy:** shared Postgres, every table `tenant_id`, middleware tenant guard on every route. Once Zone/Floor exist, guard also needs resource-scope (zone_id/floor_id).

**Frontend (in progress):** Vite + React + TS, React Router, TanStack Query, ECharts, Tailwind/shadcn, SSE for alarms. Two separate apps — client dashboard (read-only admin panel) + internal Glance-only console (owns all org/region/site/device/user writes). 5 roles: Platform Admin, Org Admin, Regional Manager, Site Manager, Operator. 3 machine types: Tea Withering, Blast Furnace, Gas Detection (placeholder, TBD-04).

**Key conventions:**
- Missing metric value → `None`, never zero-filled
- Out-of-range → flagged, kept (not dropped)
- Multiple values same metric/window → latest wins
- Unknown `node_id` → skipped, logged as warning
- Machine IDs synced by hand across `machines.yaml` ↔ `device_registry.yaml` (V1)
- All secrets via env vars

---

## Resources & Links

- [ ] `CLAUDE.md` — root project instructions
- [ ] `memory-bank/frontend-requirements.md` — role/grant model, IA doc detail
- [ ] `memory-bank/progress.md` — running build log
- [ ] `Meridian_Information_Architecture_v1.1.docx` — frontend reference input (rough, not binding spec)

## Open Questions / Decisions Pending

- Gas Detection machine metrics — placeholder pending PRD TBD-04
- UI stack for internal onboarding portal not yet decided
- Real Anedya device onboarding API not yet available (mock registry stands in)

---

## Action Items

*Append `#task` to any line you want pulled into your Daily Note.*

**Hold — DB work paused until explicitly resumed.**

- [ ] Design TimescaleDB hypertable schema for telemetry (one universal schema) #task
- [ ] Build Telemetry Consumer — read `meridian:telemetry` stream, write to TimescaleDB #task
- [ ] Swap `DeviceRegistryClient._fetch_raw` for real onboarding API once it exists #task
- [ ] Build multi-tenant REST API + middleware tenant guard #task
- [ ] Build Alarm Engine — threshold eval, Redis state, persist to DB #task
- [ ] Implement client-facing dashboard frontend (Site-tier, per `frontend-requirements.md`) #task
- [ ] Build internal Onboarding Portal (Glance-only, org/region/site/device + role grants) #task
- [ ] Build Reports Engine (scheduled aggregated reports per org, separate from UI Reports page) #task

## 📓 Log / Progress Notes

- `mock-data-generator` — complete. Two machine types (tea_withering, blast_furnace), 4 instances, per-machine interval override, 37 unit tests passing.
- `data-ingestion-pipeline` — complete. Per-node flush interval rewrite (fixed silent downsample bug where blast-furnace 30s readings collided with old global 60s timer). `DeviceRegistryClient` replaces static dicts, mock-HTTP-shaped fetch. Full test suite passing.
- Docker Compose reviewed against device-registry rewrite — no changes needed.
- 2026-07-09: Information Architecture doc v1.1 landed, supersedes old 4-tier Org/Zone/Floor/Machine design → Org/Region/Site/Device, Site-only V1, 5 roles, 3 machine types (Gas Detection new). `client/` frontend rebuilt for Site tier only (Site Dashboard, Device Dashboard ×2 variants, Alarms, Process Runs/Batch Comparison, Reports page).
- 2026-07-09: Clarified IA doc "Reports page" (client UI, single device/date CSV export) is distinct from planned Reports Engine (scheduled multi-org aggregated backend) — not a scope replacement.

## 🎯 Milestones

- [x] Mock telemetry generator (config-driven, multi machine-type)
- [x] Ingestion pipeline: WS → buffer → normalise → Redis Stream
- [x] Device registry as mock-HTTP-shaped service (no static dicts)
- [ ] TimescaleDB schema + Telemetry Consumer live
- [ ] Multi-tenant API layer with tenant guard
- [ ] Alarm Engine operational
- [ ] Client dashboard MVP (Site tier)
- [ ] Internal onboarding portal MVP
- [ ] Reports Engine MVP

// Demo comment do not read. Not important
// --preset b2xIP6qE7u
// --preset b3Zheoix4U
// --preset b7Br6guwa
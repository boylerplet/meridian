# Meridian — AI Context File

## What This Project Is
Meridian is a multi-tenant industrial telemetry analytics SaaS platform built by Glance Studios. It ingests machine telemetry from an IoT cloud (Anedya.io), normalises it, stores it in TimescaleDB, and serves it via role-segregated dashboards, alarms, and automated reports.

This is not an IoT platform. Meridian begins after data already exists in Anedya's cloud. The scope is: ingestion, storage, querying, multi-tenancy, alerting, and reporting.

## Current Build Status
Two services are implemented. The rest of the platform is not yet built.

## Services

### `mock-data-generator/` — Python, asyncio
Simulates the Anedya.io WebSocket stream. Runs a WS server on port 8765. Emits one atomic JSON message per metric per machine per interval tick. Machine types and instances are defined entirely in config — no code changes needed to add machines.

- Entry point: `main.py`
- Config: `config/machines.yaml` (instances), `config/machine_types/*.yaml` (metric definitions)
- Key classes: `Machine` (emitter), `MachineDataGenerator` (bounded random walk), `WebSocketServer` (broadcaster)
- Wire format per message: `{ "node": str, "variable": str, "value": float, "timestamp": int }`

### `data-ingestion-pipeline/` — Python, asyncio
Connects to the Anedya stream (or mock) via WebSocket. Buffers atomic messages per node on a time window, flushes normalised records to a Redis Stream.

- Entry point: `main.py`
- Config: `config/settings.yaml`
- Pipeline: `ws_client` → `TelemetryBuffer` → `Normaliser` → `RedisWriter`
- Redis Stream key: `meridian:telemetry`
- DLQ key: `meridian:telemetry:dlq`
- The device registry and metric ranges in `main.py` are static dicts in V1. Replace with DB/Redis lookups when device onboarding is built.

## Infrastructure
- **Redis** — hot cache, session store, alarm state, internal message queue (Redis Streams)
- **TimescaleDB** — primary time-series store (not yet implemented)
- **Docker Compose** — single VM deployment for V1, no Kubernetes
- Switching from mock to real Anedya stream: change `WS_URL` env var only

## Data Model
Every machine shares the same universal model: `Device → Telemetry → Events → Alarms → Process Runs`. Machine-type differences live in config and dashboard components only — not in the backend or database schema.

## Multi-Tenancy
Shared PostgreSQL database. Every table has `tenant_id`. Every query is filtered by tenant. Cross-tenant exposure is a critical security failure. A middleware-level tenant guard must be enforced on every API route.

## Key Conventions
- Missing metric values → `None` (never zero-fill)
- Out-of-range values → flagged in `NormalisedRecord.flagged`, not dropped
- Atomic WS messages are buffered per node per flush window (default 60s), then flushed as one record
- All secrets via env vars — never hardcoded
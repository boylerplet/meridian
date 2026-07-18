# CLAUDE.md

## What This Project Is
Meridian is a multi-tenant industrial telemetry analytics SaaS platform built by Glance Studios. It ingests machine telemetry from an IoT cloud (Anedya.io), normalises it, stores it in TimescaleDB, and serves it via role-segregated dashboards, alarms, and automated reports.

This is not an IoT platform. Meridian begins after data already exists in Anedya's cloud. The scope is: ingestion, storage, querying, multi-tenancy, alerting, and reporting.

## Current Build Status
Two services are implemented. No docker-compose.yml exists yet — services are run directly. No test suite exists.

## Running the Services

Each service has its own venv. Run from within the service directory.

**mock-data-generator** (requires no external dependencies):
```bash
cd mock-data-generator
pip install -r requirements.txt
python main.py
# Env overrides: WS_HOST (default 0.0.0.0), WS_PORT (default 8765), CONFIG_DIR
```

**data-ingestion-pipeline** (requires Redis):
```bash
cd data-ingestion-pipeline
pip install -r requirements.txt
python main.py
# Env overrides: WS_URL (default ws://mock-data-generator:8765), REDIS_HOST (default "redis"), CONFIG_PATH
```

For local dev, override `WS_URL=ws://localhost:8765` and `REDIS_HOST=localhost`.

## Services

### `mock-data-generator/` — Python, asyncio
Simulates the Anedya.io WebSocket stream. Runs a WS server on port 8765. Emits one atomic JSON message per metric per machine per interval tick. Machine types and instances are defined entirely in config — no code changes needed to add machines.

- Entry point: `main.py`
- Config: `config/machines.yaml` (instances + `interval_seconds`), `config/machine_types/*.yaml` (metric definitions)
- Key classes: `Machine` (emitter), `MachineDataGenerator` (bounded random walk with 5% nominal drift per tick), `WebSocketServer` (fan-out broadcaster)
- Wire format per message: `{ "node": str, "variable": str, "value": float, "timestamp": int }`
- Internal queue: `Machine` tasks → `asyncio.Queue` → `WebSocketServer._broadcaster`

### `data-ingestion-pipeline/` — Python, asyncio
Connects to the Anedya stream (or mock) via WebSocket. Buffers atomic messages per node on a time window, flushes normalised records to a Redis Stream.

- Entry point: `main.py`
- Config: `config/settings.yaml`
- Pipeline: `ws_client` → `TelemetryBuffer` → `Normaliser` → `RedisWriter`
- Redis Stream key: `meridian:telemetry`
- DLQ key: `meridian:telemetry:dlq` (Redis List — failed XADD writes land here)
- Queue topology in `main.py`: `ws_client → [buffer.ingest()] → flush_queue → normaliser_worker → normalised_queue → RedisWriter`
- The `DEVICE_REGISTRY` and `METRIC_RANGES` dicts in `main.py` are static in V1. Replace with DB/Redis lookups when device onboarding is built.

## Cross-Service Coupling (Non-Obvious)

**Machine IDs must stay in sync manually.** The `id` field in `mock-data-generator/config/machines.yaml` becomes the `node_id` on the wire. The ingestion pipeline's static `DEVICE_REGISTRY` in `data-ingestion-pipeline/main.py` maps these `node_id` values to internal `device_id`/`tenant_id`. The `METRIC_RANGES` dict in the same file must also match the metric IDs and bounds defined in `mock-data-generator/config/machine_types/*.yaml`. In V1, these are kept in sync by hand.

**Flush interval alignment.** `config/machines.yaml::interval_seconds` (mock emit rate) and `config/settings.yaml::buffer.flush_interval_seconds` (pipeline flush window) are set to 60s in both configs. They must remain aligned — if they diverge, the buffer will flush incomplete records.

## Adding a New Machine Type (Config-Only)

1. Create `mock-data-generator/config/machine_types/<type_key>.yaml` with `name` and `metrics` list (each metric needs `id`, `unit`, `min`, `max`, `nominal`, `variance`).
2. Add instance(s) to `mock-data-generator/config/machines.yaml` with `machine_type: <type_key>`.
3. Add corresponding entries to `DEVICE_REGISTRY` and `METRIC_RANGES` in `data-ingestion-pipeline/main.py`.

No Python code changes in the mock service — `config_loader.py` auto-discovers type YAMLs by machine_type key.

## Infrastructure
- **Redis** — hot cache, session store, alarm state, internal message queue (Redis Streams)
- **TimescaleDB** — primary time-series store (not yet implemented)
- **Docker Compose** — single VM deployment for V1, no Kubernetes (not yet written)
- Switching from mock to real Anedya stream: change `WS_URL` env var only

## Data Model
Every machine shares the same universal model: `Device → Telemetry → Events → Alarms → Process Runs`. Machine-type differences live in config and dashboard components only — not in the backend or database schema.

## Multi-Tenancy
Shared PostgreSQL database. Every table has `tenant_id`. Every query is filtered by tenant. Cross-tenant exposure is a critical security failure. A middleware-level tenant guard must be enforced on every API route.

## Key Conventions
- Missing metric values → `None` (never zero-fill)
- Out-of-range values → flagged in `NormalisedRecord.flagged`, value kept — not dropped
- Atomic WS messages are buffered per node per flush window (default 60s), then flushed as one `FlushRecord`
- If multiple values arrive for the same metric in one window, the latest wins
- Unknown `node_id` (not in `DEVICE_REGISTRY`) → record silently skipped, logged as warning
- All secrets via env vars — never hardcoded

## Instructions

- Memory about project found @/memory-bank/*.md
- Update @/memory-bank/progress.md when user prompts you on summarization of where we are, what we have accomplished, and what are the next steps

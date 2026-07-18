# Progress

Last updated: 2026-06-16

## Accomplished

### mock-data-generator/ — COMPLETE
- Config-driven machine type system. No code changes to add machines or metrics — only YAML.
- Two machine types: `tea_withering` (10 metrics), `blast_furnace` (10 metrics).
- Four instances running: `tea-withering-001`, `tea-withering-002`, `blast-furnace-001`, `blast-furnace-002`.
- `MachineDataGenerator`: bounded random walk with 5% nominal drift per tick — produces realistic telemetry.
- `WebSocketServer`: fan-out broadcaster, multiple clients supported.
- Emit interval: global default 60s, **per-machine override supported** via `interval_seconds` on each instance in `config/machines.yaml`. Blast furnace instances set to 30s; tea withering inherits global 60s.
- `MachineInstanceConfig` carries resolved `interval_seconds` (override or global fallback). `WebSocketServer` is interval-agnostic — each `Machine` task sleeps independently.

### mock-data-generator/ — Tests
- 37 unit tests across `tests/test_config_loader.py`, `tests/test_data_generator.py`, `tests/test_machine.py`.
- Config loader: full validation coverage (missing files, bad intervals, missing fields, min≥max, nominal out of range, per-instance interval override).
- Data generator: bounds over 2000 ticks, nominal drift from extremes, rounding, independent instances, negative ranges.
- Machine: tick output count, node IDs, variable coverage, no duplicates, correct types, multi-tick.
- `pytest-asyncio` for async machine tests; `asyncio.sleep` mocked to skip real waits.
- Dev deps in `requirements-dev.txt`. Pytest config in `pyproject.toml` (`asyncio_mode = auto`, `pythonpath = ["."]`).
- Run from WSL: `source .venv/bin/activate && pip install -r requirements-dev.txt && pytest`.

### data-ingestion-pipeline/ — COMPLETE
- `WebSocketClient`: connects to mock (or real Anedya), auto-reconnects on failure, validates + routes atomic messages.
- `TelemetryBuffer`: accumulates per-node metrics over 60s window, flushes as `FlushRecord`. Latest value wins on duplicate metric in window.
- `Normaliser`: maps `node_id` → Meridian `device_id`/`tenant_id`, validates metric ranges, flags out-of-range values (kept, not dropped), returns `None` for unknown nodes.
- `RedisWriter`: XADD to `meridian:telemetry` stream (approx MAXLEN 100k). Failed writes go to `meridian:telemetry:dlq` Redis List.
- Full async pipeline connected via `asyncio.Queue`.
- Static V1 `DEVICE_REGISTRY` and `METRIC_RANGES` in `main.py` — hand-synced with mock config.

### Project Infra / Docs
- `CLAUDE.md` created and compressed — covers run commands, queue topology, cross-service coupling, machine type addition steps.
- No docker-compose.yml yet. `mock-data-generator` has test suite; `data-ingestion-pipeline` does not yet.

## Current State

End-to-end data flow works: mock WS server → ingestion pipeline → Redis Stream (`meridian:telemetry`).
Nothing downstream of Redis exists yet. Platform is at the ingestion boundary only.

## Next Steps (Build Order)

1. **Docker Compose** — wire mock + pipeline + Redis into single `docker-compose.yml` for local dev stack.
2. **TimescaleDB schema** — design hypertable for `telemetry` records. One universal schema (no per-machine-type tables).
3. **Telemetry Consumer** — service reads from `meridian:telemetry` Redis Stream, writes to TimescaleDB.
4. **Device Onboarding** — replace static `DEVICE_REGISTRY` / `METRIC_RANGES` in `data-ingestion-pipeline/main.py` with DB/Redis lookups.
5. **API layer** — multi-tenant REST API, middleware tenant guard (`tenant_id` on every route), role-segregated endpoints.
6. **Alarm Engine** — reads telemetry, evaluates thresholds, writes alarm state to Redis, persists to TimescaleDB/PostgreSQL.
7. **Dashboard Frontend** — role-segregated views, machine telemetry charts, alarm status.
8. **Report Generation** — automated scheduled reports per tenant.

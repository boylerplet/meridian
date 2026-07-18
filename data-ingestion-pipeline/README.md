# Data Ingestion Pipeline

Connects to the Anedya telemetry stream (or the mock generator), buffers
atomic per-metric messages per node, normalises them into Meridian's
canonical record shape, and writes them to a Redis Stream for downstream
consumers (Telemetry Consumer, Alarm Consumer).

## Pipeline

```
ws_client → buffer.ingest() → flush_queue → normaliser_worker → normalised_queue → redis_writer
```

- **`stream/ws_client.py`** — persistent WebSocket client, fixed-delay reconnect, parses/validates atomic messages.
- **`core/buffer.py`** — accumulates metrics per node; flushes each node on its *own* interval (see below).
- **`core/device_registry_client.py`** — fetches device identity + metric ranges from the internal onboarding portal's `GET /api/registry` (see below), and `RegistryPoller` re-fetches on an interval so onboarding changes take effect without a restart.
- **`core/normaliser.py`** — maps `node_id` → `device_id`/`tenant_id`, flags out-of-range values, builds `NormalisedRecord`.
- **`core/redis_writer.py`** — `XADD`s to the Redis Stream; failed writes go to the DLQ (`<stream_key>:dlq`, a Redis List).

## Running

Requires Redis and the internal onboarding portal's backend (`internal-portal/backend`) running and reachable.

```bash
pip install -r requirements.txt
REGISTRY_API_KEY=... python main.py
# Env overrides: WS_URL (default ws://mock-data-generator:8765),
#                REDIS_HOST (default "redis"), CONFIG_PATH,
#                REGISTRY_URL (default http://internal-portal-backend:4000/api/registry),
#                REGISTRY_POLL_INTERVAL_SECONDS (default 30)
# REGISTRY_API_KEY is required, no default — must match the portal's REGISTRY_API_KEY.
```

Local dev (against the mock generator and portal on the same machine):

```bash
WS_URL=ws://localhost:8765 REDIS_HOST=localhost REGISTRY_URL=http://localhost:4000/api/registry REGISTRY_API_KEY=... python main.py
```

The portal has no devices in a fresh DB — seed the demo tenant/site/devices matching `mock-data-generator`'s config first: `cd internal-portal/backend && PORTAL_ADMIN_USERNAME=... PORTAL_ADMIN_PASSWORD=... npm run seed`.

## Configuration

- `config/settings.yaml` — WebSocket URL/reconnect delay, buffer flush defaults, Redis connection/stream settings, registry URL + poll interval + timeout.
- Registry API key is env-only (`REGISTRY_API_KEY`), never in `settings.yaml` — it's a secret.

## Device registry — internal onboarding portal

`DeviceRegistryClient` (`core/device_registry_client.py`) fetches device
identity and metric ranges from the internal onboarding portal's
`GET /api/registry` (`internal-portal/backend`), authenticated with a
static `X-API-Key` header (machine-to-machine — not the portal staff's
own login). `RegistryPoller` re-fetches on `device_registry.poll_interval_seconds`
(default 30s) and updates the registry's `devices`/`intervals`/`metric_ranges`
dicts **in place** — `TelemetryBuffer` and `Normaliser` hold references to
those same dict objects, so onboarding a device (or flipping its `enabled`
flag) in the portal takes effect within one poll cycle, no pipeline restart.
A failed poll logs and keeps serving the last known-good registry — a
transient portal outage doesn't blank out devices that are currently flowing.

The response shape is `{ devices: [...], metric_ranges: {...} }` — devices
carry `node_id`/`device_id`/`tenant_id`/`machine_type`/`interval_seconds`;
metric_ranges are keyed `machine_type -> metric_id -> { min, max }`. Only
`enabled = true`, non-deactivated devices/sites/tenants appear at all — a
disabled device is simply *absent* from the response.

Unknown `node_id`s (not in the registry) are silently skipped by the
normaliser and logged as a warning — never crash the pipeline. This is
also how disabling a device in the portal takes effect: it just stops
appearing in the registry, so it becomes "unknown" to the pipeline.

## Per-node flush interval

`TelemetryBuffer` no longer flushes every node on one global timer.
Each node's flush window is sourced from the registry's
`interval_seconds` (falls back to `buffer.flush_interval_seconds` in
`settings.yaml` if a node isn't in the registry). A background tick
(`buffer.tick_seconds`, default 1s) checks which nodes' windows have
elapsed and flushes only those. A node's window starts at its first
ingest (or its last flush) — not at service startup — so a 30s machine
and a 60s machine each get their own correct cadence instead of one
collapsing into the other via "latest wins".

## Key conventions

- Missing metric values → `None`, never zero-filled.
- Out-of-range values → kept, flagged in `NormalisedRecord.flagged` — never dropped.
- Multiple values for the same metric in one flush window → latest wins.
- Unknown `node_id` → silently skipped, logged as a warning.
- All secrets via env vars — never hardcoded.

## Tests

```bash
pip install -r requirements.txt -r requirements-dev.txt
pytest
```

Covers `TelemetryBuffer` (per-node flush cadence, latest-wins, window
restart semantics) using a fake injectable clock, and `DeviceRegistryClient`/
`RegistryPoller` (parsing, defaults, HTTP/connection failure modes, in-place
snapshot updates, last-known-good-on-failed-poll) using `httpx.MockTransport` —
no real sleeps, no real network.

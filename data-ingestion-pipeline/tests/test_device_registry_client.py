import httpx
import pytest

from core.device_registry_client import DeviceRegistryClient, RegistryFetchError, RegistryPoller


# ── helpers ────────────────────────────────────────────────────────────────

def _client(handler, api_key="test-key") -> DeviceRegistryClient:
    transport = httpx.MockTransport(handler)
    return DeviceRegistryClient(url="http://portal.test/api/registry", api_key=api_key, transport=transport)


def _json_handler(payload: dict, status_code: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, json=payload)
    return handler


def _devices_payload(devices=None, metric_ranges=None) -> dict:
    return {
        "devices": devices
        if devices is not None
        else [{"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace", "interval_seconds": 30}],
        "metric_ranges": metric_ranges if metric_ranges is not None else {},
    }


# ── happy path ────────────────────────────────────────────────────────────────

async def test_fetch_returns_devices_and_intervals():
    client = _client(_json_handler(_devices_payload()))
    snapshot = await client.fetch()

    assert snapshot.devices["n-1"].device_id == "dev-1"
    assert snapshot.devices["n-1"].tenant_id == "ten-1"
    assert snapshot.devices["n-1"].machine_type == "furnace"
    assert snapshot.intervals["n-1"] == 30


async def test_missing_interval_defaults_to_60():
    payload = _devices_payload(devices=[{"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace"}])
    client = _client(_json_handler(payload))
    snapshot = await client.fetch()
    assert snapshot.intervals["n-1"] == 60


async def test_multiple_devices_parsed():
    payload = _devices_payload(devices=[
        {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace", "interval_seconds": 30},
        {"node_id": "n-2", "device_id": "dev-2", "tenant_id": "ten-1", "machine_type": "cooler"},
    ])
    client = _client(_json_handler(payload))
    snapshot = await client.fetch()

    assert set(snapshot.devices.keys()) == {"n-1", "n-2"}
    assert snapshot.intervals["n-1"] == 30
    assert snapshot.intervals["n-2"] == 60


async def test_sends_api_key_header():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["x-api-key"] = request.headers.get("x-api-key")
        return httpx.Response(200, json=_devices_payload())

    client = DeviceRegistryClient(url="http://portal.test/api/registry", api_key="secret-123", transport=httpx.MockTransport(handler))
    await client.fetch()
    assert seen["x-api-key"] == "secret-123"


# ── metric ranges (folded into the same response) ─────────────────────────────

async def test_metric_ranges_parsed():
    payload = _devices_payload(metric_ranges={"furnace": {"temp": {"min": 0.0, "max": 100.0}}})
    client = _client(_json_handler(payload))
    snapshot = await client.fetch()

    assert snapshot.metric_ranges["furnace"]["temp"].min == 0.0
    assert snapshot.metric_ranges["furnace"]["temp"].max == 100.0


async def test_metric_ranges_multiple_machine_types():
    payload = _devices_payload(metric_ranges={
        "furnace": {"temp": {"min": 0.0, "max": 100.0}},
        "cooler": {"cold": {"min": -50.0, "max": 0.0}},
    })
    client = _client(_json_handler(payload))
    snapshot = await client.fetch()

    assert set(snapshot.metric_ranges.keys()) == {"furnace", "cooler"}
    assert snapshot.metric_ranges["cooler"]["cold"].max == 0.0


async def test_missing_metric_ranges_key_defaults_empty():
    payload = {"devices": [{"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace"}]}
    client = _client(_json_handler(payload))
    snapshot = await client.fetch()
    assert snapshot.metric_ranges == {}


async def test_metric_range_missing_bound_raises():
    payload = _devices_payload(metric_ranges={"furnace": {"temp": {"min": 0.0}}})  # missing max
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError, match="missing fields"):
        await client.fetch()


# ── failure modes ──────────────────────────────────────────────────────────────

async def test_http_error_status_raises():
    client = _client(_json_handler({"error": "unauthorized"}, status_code=401))
    with pytest.raises(RegistryFetchError, match="401"):
        await client.fetch()


async def test_connection_error_raises():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    client = DeviceRegistryClient(url="http://portal.test/api/registry", api_key="k", transport=httpx.MockTransport(handler))
    with pytest.raises(RegistryFetchError, match="could not reach"):
        await client.fetch()


async def test_empty_devices_list_is_valid_not_an_error():
    # Nothing onboarded yet (fresh portal DB, or before the seed script runs)
    # is a legitimate state — must not crash the pipeline.
    client = _client(_json_handler(_devices_payload(devices=[])))
    snapshot = await client.fetch()
    assert snapshot.devices == {}
    assert snapshot.intervals == {}


async def test_missing_devices_key_raises():
    client = _client(_json_handler({}))
    with pytest.raises(RegistryFetchError, match="no 'devices'"):
        await client.fetch()


async def test_entry_missing_required_field_raises():
    payload = _devices_payload(devices=[{"node_id": "n-1", "device_id": "dev-1", "machine_type": "furnace"}])  # missing tenant_id
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError, match="missing fields"):
        await client.fetch()


# ── RegistryPoller ──────────────────────────────────────────────────────────────

async def test_poller_updates_snapshot_dicts_in_place():
    client = _client(_json_handler(_devices_payload(devices=[
        {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace", "interval_seconds": 45},
    ])))
    snapshot = await client.fetch()
    devices_obj = snapshot.devices
    intervals_obj = snapshot.intervals

    poller = RegistryPoller(client, snapshot, poll_interval_seconds=1)
    await poller._poll_once()

    # same dict objects, mutated in place — not replaced
    assert snapshot.devices is devices_obj
    assert snapshot.intervals is intervals_obj
    assert snapshot.intervals["n-1"] == 45


async def test_poller_picks_up_new_and_removed_devices():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(200, json=_devices_payload(devices=[
                {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace"},
            ]))
        return httpx.Response(200, json=_devices_payload(devices=[
            {"node_id": "n-2", "device_id": "dev-2", "tenant_id": "ten-1", "machine_type": "furnace"},
        ]))

    client = DeviceRegistryClient(url="http://portal.test/api/registry", api_key="k", transport=httpx.MockTransport(handler))
    snapshot = await client.fetch()
    poller = RegistryPoller(client, snapshot, poll_interval_seconds=1)

    await poller._poll_once()
    assert set(snapshot.devices.keys()) == {"n-2"}


async def test_poller_keeps_last_good_snapshot_on_failed_poll():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(200, json=_devices_payload(devices=[
                {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace"},
            ]))
        raise httpx.ConnectError("connection refused", request=request)

    client = DeviceRegistryClient(url="http://portal.test/api/registry", api_key="k", transport=httpx.MockTransport(handler))
    snapshot = await client.fetch()
    poller = RegistryPoller(client, snapshot, poll_interval_seconds=1)

    await poller._poll_once()  # fails — must not raise, must not clear the snapshot
    assert set(snapshot.devices.keys()) == {"n-1"}

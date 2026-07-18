import pytest
from redis.exceptions import ResponseError

from core.stream_reader import TelemetryStreamReader


class FakeRedis:
    def __init__(self):
        self.xgroup_create_calls = []
        self.xreadgroup_calls = []
        self.xack_calls = []
        self.read_response = []
        self.raise_busygroup = False

    async def xgroup_create(self, name, groupname, id, mkstream=False):
        self.xgroup_create_calls.append((name, groupname, id, mkstream))
        if self.raise_busygroup:
            raise ResponseError("BUSYGROUP Consumer Group name already exists")

    async def xreadgroup(self, groupname, consumername, streams, count, block):
        self.xreadgroup_calls.append((groupname, consumername, streams, count, block))
        return self.read_response

    async def xack(self, name, groupname, *ids):
        self.xack_calls.append((name, groupname, ids))


@pytest.fixture
def redis():
    return FakeRedis()


@pytest.fixture
def reader(redis):
    return TelemetryStreamReader(
        redis_client=redis,
        stream_key="meridian:telemetry",
        group_name="tc-group",
        consumer_name="tc-1",
        batch_size=50,
        block_ms=1000,
    )


async def test_ensure_group_creates_from_start(reader, redis):
    await reader.ensure_group()
    assert redis.xgroup_create_calls == [("meridian:telemetry", "tc-group", "0", True)]


async def test_ensure_group_swallows_busygroup(reader, redis):
    redis.raise_busygroup = True
    await reader.ensure_group()  # must not raise


async def test_ensure_group_reraises_other_errors(reader, redis):
    redis.raise_busygroup = False

    async def raise_other(*a, **k):
        raise ResponseError("NOGROUP something else")

    redis.xgroup_create = raise_other
    with pytest.raises(ResponseError, match="NOGROUP"):
        await reader.ensure_group()


async def test_read_batch_returns_entries(reader, redis):
    redis.read_response = [("meridian:telemetry", [("123-0", {"a": "1"})])]
    entries = await reader.read_batch()
    assert entries == [("123-0", {"a": "1"})]


async def test_read_batch_empty_response(reader, redis):
    redis.read_response = []
    entries = await reader.read_batch()
    assert entries == []


async def test_read_batch_passes_params(reader, redis):
    await reader.read_batch()
    groupname, consumername, streams, count, block = redis.xreadgroup_calls[0]
    assert groupname == "tc-group"
    assert consumername == "tc-1"
    assert streams == {"meridian:telemetry": ">"}
    assert count == 50
    assert block == 1000


async def test_ack_calls_xack_with_ids(reader, redis):
    await reader.ack(["1-0", "2-0"])
    assert redis.xack_calls == [("meridian:telemetry", "tc-group", ("1-0", "2-0"))]


async def test_ack_skips_call_when_no_ids(reader, redis):
    await reader.ack([])
    assert redis.xack_calls == []

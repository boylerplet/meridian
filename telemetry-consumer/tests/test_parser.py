import json

import pytest

from core.parser import MalformedEntryError, parse_stream_entry


def _entry(**overrides):
    fields = {
        "device_id": "dev-1",
        "tenant_id": "ten-1",
        "node_id": "node-1",
        "batch_id": "",
        "timestamp": "1700000000",
        "metrics": json.dumps({"temp": 55.3, "humidity": None}),
        "flagged": json.dumps(["temp"]),
    }
    fields.update(overrides)
    return fields


def test_parses_one_row_per_metric():
    rows = parse_stream_entry(_entry())
    assert {r.metric_id for r in rows} == {"temp", "humidity"}


def test_row_values_correct():
    rows = parse_stream_entry(_entry())
    by_id = {r.metric_id: r for r in rows}
    assert by_id["temp"].value == 55.3
    assert by_id["humidity"].value is None


def test_flagged_metric_marked_true():
    rows = parse_stream_entry(_entry())
    by_id = {r.metric_id: r for r in rows}
    assert by_id["temp"].flagged is True
    assert by_id["humidity"].flagged is False


def test_common_fields_propagate_to_every_row():
    rows = parse_stream_entry(_entry())
    for r in rows:
        assert r.tenant_id == "ten-1"
        assert r.device_id == "dev-1"
        assert r.node_id == "node-1"


def test_empty_batch_id_becomes_none():
    rows = parse_stream_entry(_entry(batch_id=""))
    assert all(r.batch_id is None for r in rows)


def test_present_batch_id_preserved():
    rows = parse_stream_entry(_entry(batch_id="batch-42"))
    assert all(r.batch_id == "batch-42" for r in rows)


def test_missing_flagged_field_defaults_to_none_flagged():
    fields = _entry()
    del fields["flagged"]
    rows = parse_stream_entry(fields)
    assert all(r.flagged is False for r in rows)


def test_timestamp_converted_to_utc_datetime():
    rows = parse_stream_entry(_entry(timestamp="0"))
    assert rows[0].time.year == 1970


def test_missing_required_field_raises():
    fields = _entry()
    del fields["device_id"]
    with pytest.raises(MalformedEntryError, match="missing fields"):
        parse_stream_entry(fields)


def test_invalid_metrics_json_raises():
    with pytest.raises(MalformedEntryError, match="invalid field values"):
        parse_stream_entry(_entry(metrics="not-json"))


def test_invalid_timestamp_raises():
    with pytest.raises(MalformedEntryError, match="invalid field values"):
        parse_stream_entry(_entry(timestamp="not-a-number"))


def test_no_metrics_returns_empty_list():
    rows = parse_stream_entry(_entry(metrics=json.dumps({})))
    assert rows == []

import io
import json
from datetime import date, datetime, timezone

import pytest

from taskstats import ActivityEvent, InputError, read_events
from taskstats.models import RowError
from taskstats.readers import ReadStats

HEADER = "event_id,task_id,project_id,assignee,event_type,occurred_at,due_date\n"


def test_valid_row_is_parsed_with_types():
    e = ActivityEvent.from_mapping(
        {
            "event_id": "e1",
            "task_id": "t1",
            "project_id": "p",
            "assignee": " ",
            "event_type": "created",
            "occurred_at": "2026-11-01T09:00:00Z",
            "due_date": "2026-11-10",
        }
    )
    assert e.assignee is None
    assert e.occurred_at == datetime(2026, 11, 1, 9, tzinfo=timezone.utc)
    assert e.due_date == date(2026, 11, 10)


@pytest.mark.parametrize(
    ("row", "message"),
    [
        ({"event_type": "created", "occurred_at": "2026-11-01T09:00:00Z"}, "missing event_id"),
        (
            {"event_id": "e", "task_id": "t", "project_id": "p", "event_type": "teleported", "occurred_at": "2026-11-01T09:00:00Z"},
            "unknown event_type",
        ),
        ({"event_id": "e", "task_id": "t", "project_id": "p", "event_type": "created", "occurred_at": "yesterday"}, "ISO-8601"),
        ({"event_id": "e", "task_id": "t", "project_id": "p", "event_type": "created", "occurred_at": "2026-11-01T09:00:00"}, "time zone"),
        (
            {
                "event_id": "e",
                "task_id": "t",
                "project_id": "p",
                "event_type": "created",
                "occurred_at": "2026-11-01T09:00:00Z",
                "due_date": "2026-02-31",
            },
            "due_date",
        ),
        (
            {"event_id": "e" * 101, "task_id": "t", "project_id": "p", "event_type": "created", "occurred_at": "2026-11-01T09:00:00Z"},
            "longer than",
        ),
    ],
)
def test_invalid_rows_give_safe_messages(row, message):
    with pytest.raises(RowError, match=message):
        ActivityEvent.from_mapping(row)


def test_csv_reader_streams_and_skips_bad_rows():
    data = io.StringIO(HEADER + "e1,t1,p,max,created,2026-11-01T09:00:00Z,\ne2,t1,p,max,bogus,2026-11-01T09:00:00Z,\n")
    stats = ReadStats()
    events = list(read_events(data, "csv", stats))
    assert [e.event_id for e in events] == ["e1"]
    assert (stats.rows, stats.valid, stats.invalid) == (2, 1, 1)
    assert "line 3" in stats.first_errors[0]


def test_reader_is_lazy():
    data = io.StringIO(HEADER + "e1,t1,p,max,created,2026-11-01T09:00:00Z,\n")
    gen = read_events(data, "csv")
    assert next(gen).event_id == "e1"  # nothing is read until asked


def test_missing_columns_are_rejected():
    with pytest.raises(InputError, match="missing required columns"):
        list(read_events(io.StringIO("id,when\n1,2\n"), "csv"))


def test_too_many_bad_rows_stops_processing():
    rows = "".join(f"e{i},t{i},p,max,bogus,2026-11-01T09:00:00Z,\n" for i in range(200))
    with pytest.raises(InputError, match="too many invalid rows"):
        list(read_events(io.StringIO(HEADER + rows), "csv"))


def test_jsonl_reader_handles_broken_lines(tmp_path):
    path = tmp_path / "events.jsonl"
    good = {"event_id": "e1", "task_id": "t1", "project_id": "p", "event_type": "created", "occurred_at": "2026-11-01T09:00:00+00:00"}
    path.write_text(json.dumps(good) + "\n{not json\n[1,2]\n\n", encoding="utf-8")
    stats = ReadStats()
    assert len(list(read_events(path, stats=stats))) == 1
    assert stats.invalid == 2


def test_missing_file_and_non_utf8(tmp_path):
    with pytest.raises(InputError, match="not found"):
        list(read_events(tmp_path / "nope.csv"))
    bad = tmp_path / "latin1.csv"
    bad.write_bytes(HEADER.encode() + "e1,t1,p,Jos\xe9,created,2026-11-01T09:00:00Z,\n".encode("latin-1"))
    with pytest.raises(InputError, match="UTF-8"):
        list(read_events(bad))

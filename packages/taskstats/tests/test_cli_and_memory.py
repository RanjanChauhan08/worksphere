import csv
import json
import tracemalloc
from datetime import date
from pathlib import Path

from benchmark import generate
from taskstats import ActivityAggregator, read_events
from taskstats.cli import EXIT_INPUT, EXIT_OK, EXIT_USAGE, main

SAMPLE = Path(__file__).parent.parent / "samples" / "activity_sample.csv"


def test_cli_writes_all_reports_matching_the_committed_sample(tmp_path):
    assert main([str(SAMPLE), "--out", str(tmp_path), "--as-of", "2026-11-30"]) == EXIT_OK
    expected = SAMPLE.parent / "expected_output"
    for name in ("productivity.csv", "overdue.csv"):
        assert (tmp_path / name).read_text() == (expected / name).read_text()
    report = json.loads((tmp_path / "report.json").read_text())
    assert report["input"] == {"rows": 14, "valid": 13, "invalid": 1, "first_errors": ["line 14: occurred_at is not an ISO-8601 timestamp"]}
    assert not list(tmp_path.glob("*.tmp"))  # atomic writes leave no temp files


def test_cli_reports_input_errors_with_exit_code(tmp_path, capsys):
    assert main([str(tmp_path / "missing.csv"), "--out", str(tmp_path)]) == EXIT_INPUT
    assert "not found" in capsys.readouterr().err
    assert main(["--bogus-flag"]) == EXIT_USAGE


def test_memory_stays_flat_as_the_file_grows(tmp_path):
    """The key requirement: peak memory must not grow with the number of rows."""
    peaks = []
    for tasks in (5_000, 50_000):
        path = tmp_path / f"export_{tasks}.csv"
        generate(path, tasks, complete_rate=1.0)
        tracemalloc.start()
        ActivityAggregator().consume(read_events(path)).report(date(2026, 12, 31))
        peaks.append(tracemalloc.get_traced_memory()[1])
        tracemalloc.stop()
    # 10x more rows, every task closes: memory must not grow with the row count.
    assert peaks[1] < peaks[0] * 1.5, peaks
    assert peaks[1] < 5_000_000, peaks


def test_generated_file_is_valid_csv(tmp_path):
    path = tmp_path / "x.csv"
    rows = generate(path, 10)
    with path.open() as f:
        assert sum(1 for _ in csv.reader(f)) == rows + 1

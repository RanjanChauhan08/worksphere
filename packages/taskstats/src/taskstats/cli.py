"""Command line: taskstats INPUT --out DIR [--format csv|jsonl] [--as-of YYYY-MM-DD]."""

from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

from .metrics import ActivityAggregator
from .readers import InputError, ReadStats, read_events
from .writers import write_csv, write_json

EXIT_OK, EXIT_INPUT, EXIT_USAGE = 0, 1, 2


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="taskstats", description="Productivity metrics and overdue work from a task-activity export.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--out", type=Path, default=Path("reports"))
    parser.add_argument("--format", choices=["csv", "jsonl"], default=None, help="default: from the file extension")
    parser.add_argument("--as-of", type=date.fromisoformat, default=date.today(), help="date used for overdue checks")
    parser.add_argument("--max-error-rate", type=float, default=0.05)
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return EXIT_USAGE if exc.code else EXIT_OK

    stats = ReadStats()
    try:
        aggregator = ActivityAggregator().consume(read_events(args.input, args.format, stats, args.max_error_rate))
    except InputError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return EXIT_INPUT
    report = aggregator.report(args.as_of)
    files = [*write_csv(report, args.out), write_json(report, stats, args.out)]
    print(f"processed {stats.valid} events ({stats.invalid} invalid rows skipped, {report.ignored_events} ignored)")
    for f in files:
        print(f"wrote {f}")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())

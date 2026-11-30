"""Generators that stream events out of CSV or JSON-lines files without loading them."""

from __future__ import annotations

import csv
import json
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import TextIO

from .models import ActivityEvent, RowError

REQUIRED_COLUMNS = {"event_id", "task_id", "project_id", "event_type", "occurred_at"}


class InputError(Exception):
    """The file as a whole cannot be processed (wrong columns, too many bad rows)."""


@dataclass
class ReadStats:
    rows: int = 0
    valid: int = 0
    invalid: int = 0
    first_errors: list[str] = field(default_factory=list)  # capped, for the report

    def record_error(self, line: int, message: str, keep: int = 20) -> None:
        self.invalid += 1
        if len(self.first_errors) < keep:
            self.first_errors.append(f"line {line}: {message}")


def _detect_format(path: Path, fmt: str | None) -> str:
    if fmt:
        return fmt
    return "jsonl" if path.suffix.lower() in {".jsonl", ".ndjson"} else "csv"


def _csv_rows(handle: TextIO) -> Iterator[tuple[int, dict[str, object]]]:
    reader = csv.DictReader(handle)
    missing = REQUIRED_COLUMNS - set(reader.fieldnames or [])
    if missing:
        raise InputError(f"missing required columns: {', '.join(sorted(missing))}")
    for row in reader:
        yield reader.line_num, row


def _jsonl_rows(handle: TextIO) -> Iterator[tuple[int, dict[str, object] | None]]:
    for number, line in enumerate(handle, start=1):
        if not line.strip():
            continue
        try:
            value = json.loads(line)
        except json.JSONDecodeError:
            yield number, None
            continue
        yield number, value if isinstance(value, dict) else None


def read_events(
    source: Path | str | TextIO,
    fmt: str | None = None,
    stats: ReadStats | None = None,
    max_error_rate: float = 0.05,
    min_rows_for_rate: int = 100,
) -> Iterator[ActivityEvent]:
    """Yields valid events one by one. Bad rows are counted and skipped.

    Stops with InputError if more than ``max_error_rate`` of rows are invalid (after
    ``min_rows_for_rate`` rows), because a mostly-broken file would give misleading metrics.
    """
    stats = stats if stats is not None else ReadStats()
    if isinstance(source, (str, Path)):
        path = Path(source)
        if not path.is_file():
            raise InputError(f"input file not found: {path.name}")
        handle: TextIO = path.open("r", encoding="utf-8", newline="")
        fmt = _detect_format(path, fmt)
        close = True
    else:
        handle, fmt, close = source, fmt or "csv", False
    try:
        rows = _jsonl_rows(handle) if fmt == "jsonl" else _csv_rows(handle)
        for line, raw in rows:
            stats.rows += 1
            if raw is None:
                stats.record_error(line, "not a JSON object")
            else:
                try:
                    event = ActivityEvent.from_mapping(raw)
                except RowError as exc:
                    stats.record_error(line, str(exc))
                else:
                    stats.valid += 1
                    yield event
            if stats.rows >= min_rows_for_rate and stats.invalid / stats.rows > max_error_rate:
                raise InputError(f"too many invalid rows ({stats.invalid} of {stats.rows}); first: {stats.first_errors[:3]}")
    except UnicodeDecodeError as exc:
        raise InputError("file is not valid UTF-8 text") from exc
    finally:
        if close:
            handle.close()

"""Report writers. Files are written to a temporary name and renamed, so a crash never leaves half a report.

CSV uses "\n" line endings on every platform, so reports are byte-identical on Windows, macOS and Linux.
"""

from __future__ import annotations

import csv
import json
import os
from pathlib import Path

from .metrics import Report
from .readers import ReadStats

PRODUCTIVITY_COLUMNS = [
    "assignee",
    "completed",
    "on_time_rate",
    "completed_late",
    "reopened",
    "cycle_p50_hours",
    "cycle_p90_hours",
    "cycle_mean_hours",
    "lead_p50_hours",
    "lead_mean_hours",
]


def _atomic(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    return path.with_name(path.name + ".tmp")


def write_csv(report: Report, out_dir: Path) -> list[Path]:
    productivity = out_dir / "productivity.csv"
    tmp = _atomic(productivity)
    with tmp.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(PRODUCTIVITY_COLUMNS)
        for name, s in report.assignees.items():
            c, lt = s["cycle_time"], s["lead_time"]  # type: ignore[index]
            w.writerow(
                [
                    name,
                    s["completed"],
                    s["on_time_rate"],
                    s["completed_late"],
                    s["reopened"],
                    c["p50_hours"],
                    c["p90_hours"],
                    c["mean_hours"],
                    lt["p50_hours"],
                    lt["mean_hours"],
                ]
            )
    os.replace(tmp, productivity)

    overdue = out_dir / "overdue.csv"
    tmp = _atomic(overdue)
    with tmp.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["task_id", "project_id", "assignee", "due_date", "days_overdue"], lineterminator="\n")
        w.writeheader()
        w.writerows(report.overdue)
    os.replace(tmp, overdue)
    return [productivity, overdue]


def write_json(report: Report, stats: ReadStats, out_dir: Path) -> Path:
    path = out_dir / "report.json"
    tmp = _atomic(path)
    payload = {
        "as_of": report.as_of.isoformat(),
        "input": {"rows": stats.rows, "valid": stats.valid, "invalid": stats.invalid, "first_errors": stats.first_errors},
        "events_processed": report.events,
        "events_ignored": report.ignored_events,
        "open_tasks": report.open_tasks,
        "assignees": report.assignees,
        "overdue": report.overdue,
    }
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    os.replace(tmp, path)
    return path

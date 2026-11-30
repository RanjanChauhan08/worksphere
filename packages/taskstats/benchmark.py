"""Performance and memory benchmark.

Generates synthetic exports of increasing size and shows that peak memory stays flat while time grows
linearly. Run: python benchmark.py   (add --rows 2000000 for a bigger run)
"""

from __future__ import annotations

import argparse
import csv
import random
import tempfile
import time
import tracemalloc
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from taskstats import ActivityAggregator, read_events


def generate(path: Path, tasks: int, seed: int = 7, complete_rate: float = 0.9) -> int:
    """Each task: created, started, then completed (``complete_rate`` of them). Incomplete tasks stay open."""
    rng = random.Random(seed)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    rows = 0
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["event_id", "task_id", "project_id", "assignee", "event_type", "occurred_at", "due_date"])
        for i in range(tasks):
            t0 = start + timedelta(minutes=i)
            who = f"user{rng.randint(1, 50)}"
            due = (t0 + timedelta(days=rng.randint(1, 10))).date().isoformat()
            events = [("created", t0), ("started", t0 + timedelta(hours=rng.randint(1, 24)))]
            if rng.random() < complete_rate:
                events.append(("completed", t0 + timedelta(hours=rng.randint(25, 400))))
            for kind, ts in events:
                w.writerow([f"e{rows}", f"t{i}", f"p{i % 20}", who, kind, ts.isoformat(), due])
                rows += 1
    return rows


def run(tasks: int, complete_rate: float) -> dict[str, float]:
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "export.csv"
        rows = generate(path, tasks, complete_rate=complete_rate)
        size_mb = path.stat().st_size / 1e6
        tracemalloc.start()
        began = time.perf_counter()
        report = ActivityAggregator().consume(read_events(path)).report(date(2026, 12, 31))
        elapsed = time.perf_counter() - began
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
    return {
        "rows": rows,
        "file_mb": round(size_mb, 1),
        "seconds": round(elapsed, 2),
        "rows_per_sec": int(rows / elapsed),
        "peak_mb": round(peak / 1e6, 2),
        "open_tasks": report.open_tasks,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rows", type=int, default=600_000, help="largest run, in events (about 3 per task)")
    parser.add_argument("--complete-rate", type=float, default=1.0, help="share of tasks that finish; the rest stay open")
    args = parser.parse_args()
    largest = max(args.rows // 3, 1000)
    print(f"{'events':>10} {'file MB':>8} {'seconds':>8} {'events/s':>10} {'peak MB':>8} {'open tasks':>11}")
    for n in (largest // 10, largest // 3, largest):
        r = run(n, args.complete_rate)
        print(f"{r['rows']:>10} {r['file_mb']:>8} {r['seconds']:>8} {r['rows_per_sec']:>10} {r['peak_mb']:>8} {r['open_tasks']:>11}")

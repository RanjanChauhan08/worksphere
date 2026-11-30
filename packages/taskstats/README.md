# worksphere-taskstats

Streams large task-activity exports (CSV or JSON lines), calculates productivity metrics per assignee,
finds overdue work and writes CSV and JSON reports **without loading the file into memory**.

```bash
pip install -e ".[dev]"
taskstats samples/activity_sample.csv --out reports --as-of 2026-11-30
pytest --cov=taskstats
python benchmark.py                 # memory and speed at increasing file sizes
```

**Input columns:** `event_id, task_id, project_id, assignee, event_type, occurred_at, due_date`, where
`event_type` is one of `created, started, completed, reopened, assigned, deleted` and `occurred_at` is ISO 8601 with a time zone.
Events must be in time order (exports are).

**Output:** `productivity.csv` (completed, on-time rate, late, reopened, cycle and lead time p50/p90/mean),
`overdue.csv` (open tasks past due, most overdue first) and `report.json` (everything plus input statistics
and the first 20 row errors). Files are written atomically.

## How memory stays bounded

- The reader is a generator: one row in memory at a time.
- State is kept only for **open** tasks; a task's state is dropped when it completes or is deleted.
- Duration statistics use a fixed 80-bucket log histogram per assignee, so percentiles are approximate (within about ±12%), while count, mean, min and max are exact.
- Duplicate events are ignored without remembering every event id: a repeated event matches the task's last event, and a repeated "completed" finds no open task.

Results in [BENCHMARK_RESULTS.txt](BENCHMARK_RESULTS.txt): 900,000 events (65 MB) processed at about 32,000
events/s with a peak of **0.18 MB** traced memory. With 10% of tasks left open, memory grows with the open
tasks only.

## Validation and errors

Bad rows are skipped and counted, with line numbers and safe messages (row contents are never echoed). If
more than 5% of rows are invalid (after 100 rows), processing stops with exit code 1, because a mostly
broken file would produce misleading metrics. A missing file, missing columns or non-UTF-8 input also exit with 1.

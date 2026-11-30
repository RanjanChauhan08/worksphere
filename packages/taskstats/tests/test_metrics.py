from datetime import date, datetime, timedelta, timezone

from taskstats import ActivityAggregator, ActivityEvent, DurationStats

T0 = datetime(2026, 11, 1, 9, tzinfo=timezone.utc)


def ev(task, kind, hours, assignee="max", due=None, eid=None):
    return ActivityEvent(eid or f"{task}-{kind}-{hours}", task, "p", assignee, kind, T0 + timedelta(hours=hours), due)


def test_cycle_and_lead_time_and_on_time_rate():
    agg = ActivityAggregator().consume(
        [
            ev("t1", "created", 0, due=date(2026, 11, 10)),
            ev("t1", "started", 24),
            ev("t1", "completed", 72),
            ev("t2", "created", 0, due=date(2026, 11, 2)),
            ev("t2", "completed", 96),
        ]
    )
    s = agg.report(date(2026, 11, 30)).assignees["max"]
    assert s["completed"] == 2
    assert s["on_time_rate"] == 0.5
    assert s["cycle_time"]["mean_hours"] == 72.0  # (48 + 96) / 2: t2 was never started, so it counts from creation
    assert s["lead_time"]["mean_hours"] == 84.0


def test_duplicate_events_are_not_counted_twice():
    events = [ev("t1", "created", 0), ev("t1", "completed", 5), ev("t1", "completed", 5)]
    agg = ActivityAggregator().consume(events)
    assert agg.report(date(2026, 11, 30)).assignees["max"]["completed"] == 1
    assert agg.ignored == 1


def test_reassignment_credits_the_final_assignee():
    agg = ActivityAggregator().consume([ev("t1", "created", 0, "priya"), ev("t1", "assigned", 1, "max"), ev("t1", "completed", 2, None)])
    assert "max" in agg.report(date(2026, 11, 30)).assignees


def test_overdue_is_open_and_past_due_only():
    agg = ActivityAggregator().consume(
        [
            ev("late", "created", 0, due=date(2026, 11, 5)),
            ev("future", "created", 0, due=date(2026, 12, 5)),
            ev("done", "created", 0, due=date(2026, 11, 5)),
            ev("done", "completed", 1),
            ev("gone", "created", 0, due=date(2026, 11, 5)),
            ev("gone", "deleted", 1),
        ]
    )
    report = agg.report(date(2026, 11, 30))
    assert [o["task_id"] for o in report.overdue] == ["late"]
    assert report.overdue[0]["days_overdue"] == 25


def test_events_for_unknown_tasks_are_ignored_not_crashing():
    agg = ActivityAggregator().consume([ev("ghost", "completed", 1)])
    assert agg.ignored == 1 and agg.report(date(2026, 11, 30)).assignees == {}


def test_reopen_returns_the_task_to_open_and_is_counted():
    agg = ActivityAggregator().consume([ev("t", "created", 0), ev("t", "completed", 1), ev("t", "reopened", 2, due=date(2026, 11, 3))])
    report = agg.report(date(2026, 11, 30))
    assert report.assignees["max"]["reopened"] == 1
    assert report.open_tasks == 1


def test_duration_percentiles_are_close_to_exact():
    stats = DurationStats()
    values = list(range(1, 1001))
    for v in values:
        stats.add(float(v))
    p50 = stats.percentile(50)
    p90 = stats.percentile(90)
    assert abs(p50 - 500) / 500 < 0.15
    assert abs(p90 - 900) / 900 < 0.15
    assert stats.summary()["mean_hours"] == 500.5
    assert DurationStats().percentile(50) is None

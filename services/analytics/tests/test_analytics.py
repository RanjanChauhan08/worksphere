from datetime import UTC, date, datetime, timedelta

from app.analytics import cycle_time, delivery, project_health, workload
from app.schemas import ProjectIn, TaskIn

NOW = datetime(2026, 11, 30, 12, tzinfo=UTC)


def task(i, status="todo", priority="medium", assignee="u1", due=None, created_days_ago=20, started_h=None, done_days_ago=None):
    created = NOW - timedelta(days=created_days_ago)
    return TaskIn(
        id=f"t{i}",
        project_id="p",
        status=status,
        priority=priority,
        assignee_id=assignee,
        assignee_name=assignee,
        due_date=due,
        created_at=created,
        started_at=created + timedelta(hours=started_h) if started_h is not None else None,
        completed_at=NOW - timedelta(days=done_days_ago) if done_days_ago is not None else None,
    )


def test_health_is_on_track_when_work_is_ahead():
    tasks = [task(1, "done", done_days_ago=1), task(2, "done", done_days_ago=2), task(3)]
    h = project_health(ProjectIn(id="p", name="x", due_date=date(2027, 3, 1)), tasks, as_of=NOW.date())
    assert h["status"] == "on_track"
    assert h["tasks"] == {"total": 3, "done": 2, "open": 1, "overdue": 0}


def test_health_is_off_track_when_late_and_overdue():
    tasks = [task(i, due=date(2026, 11, 1)) for i in range(4)]
    h = project_health(ProjectIn(id="p", name="x", due_date=date(2026, 11, 20)), tasks, as_of=NOW.date())
    assert h["status"] == "off_track"
    assert "past the project due date" in h["reasons"]
    assert h["daysUntilDue"] == -10


def test_health_handles_an_empty_project():
    h = project_health(ProjectIn(id="p", name="x"), [], as_of=NOW.date())
    assert h["completion"] == 0 and h["status"] == "on_track"


def test_workload_weights_priority_and_flags_overload():
    tasks = [task(i, priority="high", assignee="busy") for i in range(6)] + [
        task(10, assignee="calm"),
        task(11, "done", done_days_ago=1, assignee="calm"),
    ]
    w = workload(tasks, as_of=NOW.date())
    busy = next(m for m in w["members"] if m["assigneeId"] == "busy")
    calm = next(m for m in w["members"] if m["assigneeId"] == "calm")
    assert (busy["load"], calm["load"], calm["open"]) == (18, 2, 1)
    assert busy["overloaded"] and not calm["overloaded"]


def test_cycle_time_uses_start_time_and_window():
    tasks = [
        task(1, "done", started_h=0, created_days_ago=10, done_days_ago=9),  # 24 h
        task(2, "done", started_h=0, created_days_ago=100, done_days_ago=90),
    ]  # outside 30 days
    c = cycle_time(tasks, 30, now=NOW)
    assert c["overall"]["count"] == 1
    assert c["overall"]["mean_hours"] == 24.0


def test_delivery_counts_weeks_and_on_time_rate():
    tasks = [task(1, "done", due=date(2026, 11, 29), done_days_ago=2), task(2, "done", due=date(2026, 11, 20), done_days_ago=2), task(3)]
    d = delivery(tasks, 30, now=NOW)
    assert d["onTimeRate"] == 0.5
    assert sum(w["completed"] for w in d["weeks"]) == 2
    assert sum(w["created"] for w in d["weeks"]) == 3

"""Pure analytics functions: no I/O, so they are easy to test and reason about."""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from taskstats import DurationStats

from .schemas import ProjectIn, TaskIn


def _today() -> date:
    return datetime.now(UTC).date()


def _overdue(t: TaskIn, as_of: date) -> bool:
    return t.status != "done" and t.due_date is not None and t.due_date < as_of


def project_health(project: ProjectIn, tasks: list[TaskIn], as_of: date | None = None) -> dict:
    """RAG status from completion, overdue work and schedule progress."""
    as_of = as_of or _today()
    total = len(tasks)
    done = sum(t.status == "done" for t in tasks)
    overdue = sum(_overdue(t, as_of) for t in tasks)
    completion = done / total if total else 0.0
    overdue_ratio = overdue / total if total else 0.0

    schedule_gap = 0.0
    days_left = None
    if project.due_date:
        days_left = (project.due_date - as_of).days
        first = min((t.created_at.date() for t in tasks), default=as_of)
        span = max((project.due_date - first).days, 1)
        elapsed = min(max((as_of - first).days / span, 0.0), 1.0)
        schedule_gap = max(elapsed - completion, 0.0)  # how far behind an even pace

    risk = round(
        min(1.0, 0.6 * overdue_ratio + 0.4 * schedule_gap + (0.3 if days_left is not None and days_left < 0 and completion < 1 else 0)), 3
    )
    status = "on_track" if risk < 0.25 else "at_risk" if risk < 0.5 else "off_track"
    reasons = []
    if overdue:
        reasons.append(f"{overdue} overdue task(s)")
    if schedule_gap > 0.2:
        reasons.append(f"{round(schedule_gap * 100)}% behind an even pace")
    if days_left is not None and days_left < 0 and completion < 1:
        reasons.append("past the project due date")
    return {
        "projectId": project.id,
        "status": status,
        "riskScore": risk,
        "completion": round(completion, 3),
        "tasks": {"total": total, "done": done, "open": total - done, "overdue": overdue},
        "daysUntilDue": days_left,
        "reasons": reasons,
    }


def workload(tasks: list[TaskIn], as_of: date | None = None) -> dict:
    """Open work per person, weighted by priority, to spot overload."""
    as_of = as_of or _today()
    weight = {"low": 1, "medium": 2, "high": 3}
    people: dict[str, dict] = defaultdict(lambda: {"name": None, "open": 0, "inProgress": 0, "overdue": 0, "load": 0})
    for t in tasks:
        if t.status == "done":
            continue
        key = t.assignee_id or "unassigned"
        p = people[key]
        p["name"] = t.assignee_name or ("Unassigned" if key == "unassigned" else None)
        p["open"] += 1
        p["inProgress"] += t.status in ("in_progress", "in_review")
        p["overdue"] += _overdue(t, as_of)
        p["load"] += weight[t.priority]
    assigned = [v["load"] for k, v in people.items() if k != "unassigned"]
    average = sum(assigned) / len(assigned) if assigned else 0
    members = [
        {"assigneeId": None if k == "unassigned" else k, **v, "overloaded": k != "unassigned" and average > 0 and v["load"] > 1.5 * average}
        for k, v in people.items()
    ]
    members.sort(key=lambda m: -m["load"])
    return {"averageLoad": round(average, 2), "members": members}


def cycle_time(tasks: list[TaskIn], days: int, now: datetime | None = None) -> dict:
    """Start-to-done time for tasks finished in the window. Reuses the streaming stats from taskstats."""
    now = now or datetime.now(UTC)
    since = now - timedelta(days=days)
    overall, by_priority = DurationStats(), defaultdict(DurationStats)
    for t in tasks:
        if t.completed_at and t.completed_at >= since:
            hours = (t.completed_at - (t.started_at or t.created_at)).total_seconds() / 3600
            overall.add(hours)
            by_priority[t.priority].add(hours)
    return {"windowDays": days, "overall": overall.summary(), "byPriority": {k: v.summary() for k, v in sorted(by_priority.items())}}


def delivery(tasks: list[TaskIn], days: int, now: datetime | None = None) -> dict:
    """Weekly created vs completed counts and the on-time completion rate."""
    now = now or datetime.now(UTC)
    since = now - timedelta(days=days)
    weeks: dict[str, dict[str, int]] = defaultdict(lambda: {"created": 0, "completed": 0})

    def week(d: datetime) -> str:
        monday = (d - timedelta(days=d.weekday())).date()
        return monday.isoformat()

    on_time = late = 0
    for t in tasks:
        if t.created_at >= since:
            weeks[week(t.created_at)]["created"] += 1
        if t.completed_at and t.completed_at >= since:
            weeks[week(t.completed_at)]["completed"] += 1
            if t.due_date:
                if t.completed_at.date() <= t.due_date:
                    on_time += 1
                else:
                    late += 1
    completed = sum(w["completed"] for w in weeks.values())
    return {
        "windowDays": days,
        "throughputPerWeek": round(completed / max(days / 7, 1), 2),
        "onTimeRate": round(on_time / (on_time + late), 3) if on_time + late else None,
        "weeks": [{"weekStart": k, **v} for k, v in sorted(weeks.items())],
    }

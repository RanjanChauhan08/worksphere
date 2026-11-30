"""Constant-memory aggregation of task activity."""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime

from .models import ActivityEvent

# Log-spaced histogram buckets (in hours) for approximate percentiles in O(1) memory per assignee.
_BUCKET_BASE = 1.25
_BUCKETS = 80  # covers 0 h to roughly 1.25**79 h, far beyond any real cycle time


def _bucket(hours: float) -> int:
    if hours <= 1:
        return 0
    return min(_BUCKETS - 1, int(math.log(hours, _BUCKET_BASE)) + 1)


def _bucket_mid(index: int) -> float:
    """Geometric middle of a bucket: halves the worst-case error compared with reporting its edge."""
    if index == 0:
        return 0.5
    return math.sqrt(_BUCKET_BASE ** (index - 1) * _BUCKET_BASE**index)


@dataclass
class DurationStats:
    """Streaming statistics: exact count/mean/min/max; percentiles approximate (within about ±12%)."""

    count: int = 0
    total_hours: float = 0.0
    min_hours: float = math.inf
    max_hours: float = 0.0
    histogram: list[int] = field(default_factory=lambda: [0] * _BUCKETS)

    def add(self, hours: float) -> None:
        hours = max(hours, 0.0)
        self.count += 1
        self.total_hours += hours
        self.min_hours = min(self.min_hours, hours)
        self.max_hours = max(self.max_hours, hours)
        self.histogram[_bucket(hours)] += 1

    def percentile(self, p: float) -> float | None:
        if not self.count:
            return None
        target = max(1, math.ceil(self.count * p / 100))
        seen = 0
        for index, n in enumerate(self.histogram):
            seen += n
            if seen >= target:
                return round(min(max(_bucket_mid(index), self.min_hours), self.max_hours), 2)
        return round(self.max_hours, 2)

    def summary(self) -> dict[str, float | int | None]:
        return {
            "count": self.count,
            "mean_hours": round(self.total_hours / self.count, 2) if self.count else None,
            "min_hours": round(self.min_hours, 2) if self.count else None,
            "p50_hours": self.percentile(50),
            "p90_hours": self.percentile(90),
            "max_hours": round(self.max_hours, 2) if self.count else None,
        }


@dataclass
class AssigneeStats:
    completed: int = 0
    completed_on_time: int = 0
    completed_late: int = 0
    reopened: int = 0
    cycle: DurationStats = field(default_factory=DurationStats)
    lead: DurationStats = field(default_factory=DurationStats)


@dataclass(slots=True)
class _OpenTask:
    project_id: str
    assignee: str | None
    created_at: datetime
    started_at: datetime | None
    due_date: date | None
    last_signature: tuple[str, datetime]


@dataclass
class Report:
    as_of: date
    events: int
    ignored_events: int
    assignees: dict[str, dict[str, object]]
    overdue: list[dict[str, object]]
    open_tasks: int


class ActivityAggregator:
    """Consumes events in time order. State is kept only for tasks that are still open."""

    UNASSIGNED = "(unassigned)"

    def __init__(self) -> None:
        self._open: dict[str, _OpenTask] = {}
        self._assignees: dict[str, AssigneeStats] = {}
        self.events = 0
        self.ignored = 0  # duplicates and events for unknown or closed tasks

    def _stats(self, assignee: str | None) -> AssigneeStats:
        key = assignee or self.UNASSIGNED
        if key not in self._assignees:
            self._assignees[key] = AssigneeStats()
        return self._assignees[key]

    def add(self, e: ActivityEvent) -> None:
        self.events += 1
        task = self._open.get(e.task_id)
        signature = (e.event_type, e.occurred_at)

        if e.event_type in {"created", "reopened"}:
            if task is not None:
                self.ignored += 1  # already open: a duplicate create
                return
            if e.event_type == "reopened":
                self._stats(e.assignee).reopened += 1
            self._open[e.task_id] = _OpenTask(e.project_id, e.assignee, e.occurred_at, None, e.due_date, signature)
            return

        # Any other event needs an open task. A repeated "completed" for an already-closed task lands
        # here and is ignored, so duplicates in the export are never counted twice.
        if task is None or task.last_signature == signature:
            self.ignored += 1
            return
        task.last_signature = signature

        if e.event_type == "assigned":
            task.assignee = e.assignee
            if e.due_date:
                task.due_date = e.due_date
        elif e.event_type == "started":
            task.started_at = task.started_at or e.occurred_at
        elif e.event_type == "deleted":
            del self._open[e.task_id]
        elif e.event_type == "completed":
            stats = self._stats(e.assignee or task.assignee)
            stats.completed += 1
            start = task.started_at or task.created_at
            stats.cycle.add((e.occurred_at - start).total_seconds() / 3600)
            stats.lead.add((e.occurred_at - task.created_at).total_seconds() / 3600)
            if task.due_date:
                if e.occurred_at.date() <= task.due_date:
                    stats.completed_on_time += 1
                else:
                    stats.completed_late += 1
            del self._open[e.task_id]

    def consume(self, events: Iterable[ActivityEvent]) -> ActivityAggregator:
        for e in events:
            self.add(e)
        return self

    def report(self, as_of: date) -> Report:
        assignees: dict[str, dict[str, object]] = {}
        for name, s in sorted(self._assignees.items()):
            due_known = s.completed_on_time + s.completed_late
            assignees[name] = {
                "completed": s.completed,
                "on_time_rate": round(s.completed_on_time / due_known, 3) if due_known else None,
                "completed_late": s.completed_late,
                "reopened": s.reopened,
                "cycle_time": s.cycle.summary(),
                "lead_time": s.lead.summary(),
            }
        overdue = [
            {
                "task_id": task_id,
                "project_id": t.project_id,
                "assignee": t.assignee or self.UNASSIGNED,
                "due_date": t.due_date.isoformat(),
                "days_overdue": (as_of - t.due_date).days,
            }
            for task_id, t in self._open.items()
            if t.due_date and t.due_date < as_of
        ]
        overdue.sort(key=lambda r: (-int(r["days_overdue"]), str(r["task_id"])))
        return Report(as_of, self.events, self.ignored, assignees, overdue, len(self._open))

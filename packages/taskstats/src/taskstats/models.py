"""Validated activity event."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime

EVENT_TYPES = frozenset({"created", "started", "completed", "reopened", "assigned", "deleted"})
MAX_ID_LENGTH = 100


class RowError(ValueError):
    """One input row is invalid. The message is safe to show and never echoes the whole row."""


@dataclass(frozen=True, slots=True)
class ActivityEvent:
    event_id: str
    task_id: str
    project_id: str
    assignee: str | None
    event_type: str
    occurred_at: datetime
    due_date: date | None

    @classmethod
    def from_mapping(cls, row: dict[str, object]) -> ActivityEvent:
        def text(name: str, required: bool = True) -> str | None:
            value = row.get(name)
            value = "" if value is None else str(value).strip()
            if not value:
                if required:
                    raise RowError(f"missing {name}")
                return None
            if len(value) > MAX_ID_LENGTH:
                raise RowError(f"{name} is longer than {MAX_ID_LENGTH} characters")
            return value

        event_type = text("event_type")
        if event_type not in EVENT_TYPES:
            raise RowError(f"unknown event_type {event_type!r}")
        try:
            occurred_at = datetime.fromisoformat(str(text("occurred_at")).replace("Z", "+00:00"))
        except ValueError as exc:
            raise RowError("occurred_at is not an ISO-8601 timestamp") from exc
        if occurred_at.tzinfo is None:
            raise RowError("occurred_at must include a time zone (for example Z)")
        due_raw = text("due_date", required=False)
        try:
            due = date.fromisoformat(due_raw) if due_raw else None
        except ValueError as exc:
            raise RowError("due_date is not a YYYY-MM-DD date") from exc
        return cls(
            event_id=str(text("event_id")),
            task_id=str(text("task_id")),
            project_id=str(text("project_id")),
            assignee=text("assignee", required=False),
            event_type=event_type,
            occurred_at=occurred_at,
            due_date=due,
        )

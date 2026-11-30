"""Streaming analysis of WorkSphere task-activity exports.

Reads events one at a time, so memory depends on the number of *open* tasks and assignees,
never on the size of the file.
"""

from .metrics import ActivityAggregator, DurationStats, Report
from .models import EVENT_TYPES, ActivityEvent
from .readers import InputError, read_events

__all__ = ["ActivityAggregator", "ActivityEvent", "DurationStats", "EVENT_TYPES", "InputError", "Report", "read_events"]
__version__ = "1.0.0"

"""Request and response models. Every payload is validated before any computation."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Status = Literal["todo", "in_progress", "in_review", "done"]
Priority = Literal["low", "medium", "high"]
MAX_TASKS = 5000


class TaskIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=64)
    project_id: str = Field(min_length=1, max_length=64)
    status: Status
    priority: Priority = "medium"
    assignee_id: str | None = None
    assignee_name: str | None = Field(default=None, max_length=120)
    due_date: date | None = None
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None

    @model_validator(mode="after")
    def consistent(self) -> "TaskIn":
        if (self.status == "done") != (self.completed_at is not None):
            raise ValueError("completed_at must be set exactly when status is done")
        if self.completed_at and self.completed_at < self.created_at:
            raise ValueError("completed_at cannot be before created_at")
        return self


class ProjectIn(BaseModel):
    id: str
    name: str = Field(max_length=100)
    due_date: date | None = None


class TasksRequest(BaseModel):
    tasks: list[TaskIn] = Field(max_length=MAX_TASKS)


class WindowRequest(TasksRequest):
    days: int = Field(default=30, ge=1, le=365)


class ProjectHealthRequest(TasksRequest):
    project: ProjectIn
    as_of: date | None = None

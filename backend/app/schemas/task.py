"""Task request, update, response, and filter schemas."""

from datetime import date, datetime
from typing import Any, List, Literal, Optional, Union
from pydantic import Field, field_validator, model_validator

from app.schemas.common import CamelModel


def _parse_iso_date(value: Union[date, str], field_name: str) -> date:
    """Parse a date or ISO-8601 date string into a date object, raising ValueError on malformed input."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raw = str(value).strip()
    if not raw:
        raise ValueError(f"{field_name} cannot be blank")
    date_part = raw.split("T")[0]
    try:
        return date.fromisoformat(date_part)
    except ValueError as exc:
        raise ValueError(f"Invalid {field_name} format: '{value}'. Expected YYYY-MM-DD.") from exc


def _validate_non_blank_title(value: str) -> str:
    """Ensure task title is not whitespace-only and meets minimum length after trimming."""
    stripped = value.strip()
    if len(stripped) < 3:
        raise ValueError("Title must contain at least 3 non-whitespace characters")
    return stripped


def _validate_non_blank_tags(tags: List[str]) -> List[str]:
    """Ensure task tags do not contain whitespace-only entries."""
    cleaned: List[str] = []
    for tag in tags:
        stripped = tag.strip()
        if not stripped:
            raise ValueError("Tags cannot contain blank or whitespace-only values")
        cleaned.append(stripped)
    return cleaned


class TaskBase(CamelModel):
    """Base fields common across Task schemas."""

    title: str = Field(..., min_length=3, max_length=100)
    description: Optional[str] = Field(default="", max_length=2000)
    project_id: str = Field(..., min_length=1)
    status: str = Field(default="TODO")
    priority: Literal["LOW", "MEDIUM", "HIGH"] = Field(default="MEDIUM")
    assignee_id: Optional[str] = Field(default=None)
    start_date: Optional[Union[date, str]] = Field(default=None)
    due_date: Union[date, str] = Field(...)
    tags: List[str] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _validate_non_blank_title(v)

    @field_validator("project_id")
    @classmethod
    def validate_project_id(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Project ID cannot be blank or whitespace-only")
        return stripped

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, v: List[str]) -> List[str]:
        return _validate_non_blank_tags(v)

    @field_validator("start_date")
    @classmethod
    def validate_start_date(cls, v: Optional[Union[date, str]]) -> Optional[date]:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        return _parse_iso_date(v, "startDate")

    @field_validator("due_date")
    @classmethod
    def validate_due_date(cls, v: Union[date, str]) -> date:
        return _parse_iso_date(v, "dueDate")


class TaskCreate(TaskBase):
    """Payload to create a new task with date validation."""

    @model_validator(mode="after")
    def validate_dates(self) -> "TaskCreate":
        if self.start_date and self.due_date:
            start = _parse_iso_date(self.start_date, "startDate")
            due = _parse_iso_date(self.due_date, "dueDate")
            if start > due:
                raise ValueError("Start date cannot be after due date")
        return self


class TaskUpdate(CamelModel):
    """Payload to update an existing task."""

    title: Optional[str] = Field(default=None, min_length=3, max_length=100)
    description: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[str] = None
    priority: Optional[Literal["LOW", "MEDIUM", "HIGH"]] = None
    assignee_id: Optional[str] = None
    start_date: Optional[Union[date, str]] = None
    due_date: Optional[Union[date, str]] = None
    tags: Optional[List[str]] = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_non_blank_title(v)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        return _validate_non_blank_tags(v)

    @field_validator("start_date")
    @classmethod
    def validate_start_date(cls, v: Optional[Union[date, str]]) -> Optional[Union[date, str]]:
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return ""
        return _parse_iso_date(v, "startDate")

    @field_validator("due_date")
    @classmethod
    def validate_due_date(cls, v: Optional[Union[date, str]]) -> Optional[date]:
        if v is None:
            return None
        return _parse_iso_date(v, "dueDate")

    @model_validator(mode="after")
    def validate_dates(self) -> "TaskUpdate":
        if self.start_date and self.due_date:
            start = _parse_iso_date(self.start_date, "startDate")
            due = _parse_iso_date(self.due_date, "dueDate")
            if start > due:
                raise ValueError("Start date cannot be after due date")
        return self


class TaskResponse(CamelModel):
    """Complete Task representation matching frontend contracts."""

    id: str
    title: str
    description: Optional[str] = Field(default="")
    project_id: str
    status: str
    priority: Literal["LOW", "MEDIUM", "HIGH"]
    assignee_id: Optional[str] = None
    start_date: Optional[Union[date, str]] = None
    due_date: Union[date, str]
    tags: List[str] = Field(default_factory=list)
    created_by_id: str
    created_at: Union[datetime, str]
    updated_at: Union[datetime, str]

    @field_validator("tags", mode="before")
    @classmethod
    def default_tags(cls, v: Any) -> List[str]:
        if v is None:
            return []
        return v


class TaskFilterParams(CamelModel):
    """Filter parameters accepted by the GET /api/tasks endpoint."""

    project_id: Optional[str] = None
    status: Optional[str] = "ALL"
    priority: Optional[str] = "ALL"
    assignee_id: Optional[str] = "ALL"
    search: Optional[str] = None
    limit: Optional[int] = None
    offset: Optional[int] = None


from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.follow_up_case import FollowUpPriority, FollowUpStatus


class FollowUpCaseCreate(BaseModel):
    student_id: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=150)
    description: str | None = None
    priority: FollowUpPriority
    responsible_user_id: int | None = Field(default=None, ge=1)


class FollowUpCaseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = None
    priority: FollowUpPriority | None = None
    responsible_user_id: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def validate_update_fields(self) -> "FollowUpCaseUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")

        if "title" in self.model_fields_set and self.title is None:
            raise ValueError("title cannot be null")

        if "priority" in self.model_fields_set and self.priority is None:
            raise ValueError("priority cannot be null")

        return self

class FollowUpCaseStatusUpdate(BaseModel):
    status: FollowUpStatus
    reopen: bool = False


class FollowUpCaseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    student_name: str
    enrollment_code: str
    class_id: int | None
    class_name: str | None
    title: str
    description: str | None
    status: FollowUpStatus
    priority: FollowUpPriority
    responsible_user_id: int | None
    responsible_user_name: str | None
    opened_at: datetime
    completed_at: datetime | None


class FollowUpCaseListResponse(BaseModel):
    items: list[FollowUpCaseResponse]
    page: int
    page_size: int
    total: int
    total_pages: int

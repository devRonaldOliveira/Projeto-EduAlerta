from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.next_action import NextActionStatus


class NextActionCreate(BaseModel):
    description: str = Field(min_length=1)
    due_date: date


class NextActionStatusUpdate(BaseModel):
    status: NextActionStatus


class NextActionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    follow_up_case_id: int
    responsible_user_id: int | None
    responsible_user_name: str | None
    description: str
    due_date: date
    status: NextActionStatus
    created_at: datetime

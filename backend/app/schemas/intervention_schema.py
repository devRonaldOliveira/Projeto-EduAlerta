from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class InterventionCreate(BaseModel):
    type: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1)


class InterventionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    follow_up_case_id: int
    responsible_user_id: int
    responsible_user_name: str
    type: str
    description: str
    performed_at: datetime

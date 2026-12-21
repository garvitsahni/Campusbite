from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Diet = Literal["veg", "egg", "nonveg"]


class VerifyEmailRequest(BaseModel):
    campus_id: int
    email: str = Field(min_length=3, max_length=160)


class StudentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    campus_id: int
    name: str
    email: str
    diet: str
    monthly_budget_paise: int
    protein_goal_g: int | None
    verified_at: datetime


class VerifyEmailResponse(BaseModel):
    verified: bool
    email: str
    campus_id: int
    needs_profile: bool
    student_id: int | None = None
    token: str | None = None
    student: StudentOut | None = None
    simulated: bool = True


class StudentCreateRequest(BaseModel):
    campus_id: int
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=160)
    diet: Diet
    monthly_budget_paise: int = Field(ge=0)
    protein_goal_g: int | None = Field(default=None, ge=0, le=500)


class StudentUpdateRequest(BaseModel):
    """Partial preference update; omitted fields are left unchanged."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    diet: Diet | None = None
    monthly_budget_paise: int | None = Field(default=None, ge=0)
    protein_goal_g: int | None = Field(default=None, ge=0, le=500)


class StudentCreatedResponse(BaseModel):
    student: StudentOut
    token: str
    simulated: bool = True

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_coordinator
from app.database.connection import get_db
from app.models.user import User
from app.schemas.intervention_schema import InterventionCreate, InterventionResponse
from app.services.intervention_service import (
    InterventionCaseCompletedError,
    InterventionCaseNotFoundError,
    InterventionService,
)


router = APIRouter(
    prefix="/follow-up-cases/{case_id}/interventions",
    tags=["interventions"],
    dependencies=[Depends(get_current_coordinator)],
)
DbSession = Annotated[Session, Depends(get_db)]


def _response(row) -> InterventionResponse:
    intervention, responsible_user_name = row
    return InterventionResponse(
        id=intervention.id,
        follow_up_case_id=intervention.follow_up_case_id,
        responsible_user_id=intervention.responsible_user_id,
        responsible_user_name=responsible_user_name,
        type=intervention.type,
        description=intervention.description,
        performed_at=intervention.performed_at,
    )


@router.post("", response_model=InterventionResponse, status_code=status.HTTP_201_CREATED)
def create_intervention(
    case_id: int,
    payload: InterventionCreate,
    current_user: Annotated[User, Depends(get_current_coordinator)],
    db: DbSession,
) -> InterventionResponse:
    try:
        service = InterventionService()
        intervention = service.create(
            db,
            follow_up_case_id=case_id,
            responsible_user=current_user,
            intervention_type=payload.type,
            description=payload.description,
        )
        return _response((intervention, current_user.name))
    except InterventionCaseNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Follow-up case not found") from exc
    except InterventionCaseCompletedError as exc:
        raise HTTPException(
            status_code=409,
            detail="Completed follow-up cases do not accept new interventions",
        ) from exc


@router.get("", response_model=list[InterventionResponse])
def list_interventions(case_id: int, db: DbSession) -> list[InterventionResponse]:
    try:
        rows = InterventionService().list_for_case(db, case_id)
        return [_response(row) for row in rows]
    except InterventionCaseNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Follow-up case not found") from exc

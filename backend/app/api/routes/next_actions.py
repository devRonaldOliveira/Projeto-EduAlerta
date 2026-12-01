from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_coordinator
from app.database.connection import get_db
from app.models.next_action import NextActionStatus
from app.models.user import User
from app.schemas.next_action_schema import (
    NextActionCreate,
    NextActionResponse,
    NextActionStatusUpdate,
)
from app.services.next_action_service import (
    NextActionCaseCompletedError,
    NextActionCaseNotFoundError,
    NextActionDueDateError,
    NextActionNotFoundError,
    NextActionService,
)


router = APIRouter(
    prefix="/follow-up-cases/{case_id}/next-actions",
    tags=["next-actions"],
    dependencies=[Depends(get_current_coordinator)],
)
DbSession = Annotated[Session, Depends(get_db)]


def _response(row) -> NextActionResponse:
    action, responsible_user_name = row
    return NextActionResponse(
        id=action.id,
        follow_up_case_id=action.follow_up_case_id,
        responsible_user_id=action.responsible_user_id,
        responsible_user_name=responsible_user_name,
        description=action.description,
        due_date=action.due_date,
        status=action.status,
        created_at=action.created_at,
    )


@router.post("", response_model=NextActionResponse, status_code=status.HTTP_201_CREATED)
def create_next_action(
    case_id: int,
    payload: NextActionCreate,
    current_user: Annotated[User, Depends(get_current_coordinator)],
    db: DbSession,
) -> NextActionResponse:
    try:
        action = NextActionService().create(
            db,
            follow_up_case_id=case_id,
            responsible_user=current_user,
            description=payload.description,
            due_date=payload.due_date,
        )
        return _response((action, current_user.name))
    except NextActionCaseNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Follow-up case not found") from exc
    except NextActionCaseCompletedError as exc:
        raise HTTPException(
            status_code=409,
            detail="Completed follow-up cases do not accept new next actions",
        ) from exc
    except NextActionDueDateError as exc:
        raise HTTPException(
            status_code=422,
            detail="Due date cannot be earlier than today",
        ) from exc


@router.get("", response_model=list[NextActionResponse])
def list_next_actions(case_id: int, db: DbSession) -> list[NextActionResponse]:
    try:
        rows = NextActionService().list_for_case(db, case_id)
        return [_response(row) for row in rows]
    except NextActionCaseNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Follow-up case not found") from exc


@router.patch("/{action_id}/status", response_model=NextActionResponse)
def update_next_action_status(
    case_id: int,
    action_id: int,
    payload: NextActionStatusUpdate,
    db: DbSession,
) -> NextActionResponse:
    if payload.status not in {NextActionStatus.COMPLETED, NextActionStatus.CANCELLED}:
        raise HTTPException(
            status_code=422,
            detail="Only completed or cancelled status is allowed",
        )
    try:
        service = NextActionService()
        row = service.repository.get_by_id(db, action_id)
        if row is None or row[0].follow_up_case_id != case_id:
            raise NextActionNotFoundError
        action = service.update_status(
            db,
            action_id=action_id,
            status=payload.status,
        )
        return _response((action, row[1]))
    except NextActionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Next action not found") from exc

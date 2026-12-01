from math import ceil
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_coordinator
from app.database.connection import get_db
from app.models.follow_up_case import FollowUpPriority, FollowUpStatus
from app.schemas.follow_up_case_schema import (
    FollowUpCaseCreate,
    FollowUpCaseListResponse,
    FollowUpCaseResponse,
    FollowUpCaseStatusUpdate,
    FollowUpCaseUpdate,
)
from app.services.follow_up_case_service import (
    ActiveFollowUpCaseExistsError,
    FollowUpCaseCompletedError,
    FollowUpCaseNotFoundError,
    FollowUpCaseService,
    FollowUpResponsibleNotFoundError,
    FollowUpStudentNotFoundError,
    InvalidFollowUpTransitionError,
)


router = APIRouter(
    prefix="/follow-up-cases",
    tags=["follow-up-cases"],
    dependencies=[Depends(get_current_coordinator)],
)
DbSession = Annotated[Session, Depends(get_db)]


def _response(row) -> FollowUpCaseResponse:
    case, student_name, enrollment_code, class_id, class_name, responsible_name = row
    return FollowUpCaseResponse(
        id=case.id,
        student_id=case.student_id,
        student_name=student_name,
        enrollment_code=enrollment_code,
        class_id=class_id,
        class_name=class_name,
        title=case.title,
        description=case.description,
        status=case.status,
        priority=case.priority,
        responsible_user_id=case.responsible_user_id,
        responsible_user_name=responsible_name,
        opened_at=case.opened_at,
        completed_at=case.completed_at,
    )


@router.post("", response_model=FollowUpCaseResponse, status_code=status.HTTP_201_CREATED)
def create_case(payload: FollowUpCaseCreate, db: DbSession) -> FollowUpCaseResponse:
    try:
        service = FollowUpCaseService()
        case = service.create(db, **payload.model_dump())
        return _response(service.get(db, case.id))
    except FollowUpStudentNotFoundError as exc:
        raise HTTPException(404, "Student not found") from exc
    except FollowUpResponsibleNotFoundError as exc:
        raise HTTPException(404, "Responsible user not found") from exc
    except ActiveFollowUpCaseExistsError as exc:
        raise HTTPException(409, "Student already has an active follow-up case") from exc


@router.get("", response_model=FollowUpCaseListResponse)
def list_cases(
    db: DbSession,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status_filter: FollowUpStatus | None = Query(default=None, alias="status"),
    priority: FollowUpPriority | None = None,
    student_id: int | None = Query(default=None, ge=1),
    responsible_user_id: int | None = Query(default=None, ge=1),
    search: str | None = None,
) -> FollowUpCaseListResponse:
    rows, total = FollowUpCaseService().list(
        db, page=page, page_size=page_size, status=status_filter,
        priority=priority, student_id=student_id,
        responsible_user_id=responsible_user_id, search=search,
    )
    return FollowUpCaseListResponse(
        items=[_response(row) for row in rows], page=page, page_size=page_size,
        total=total, total_pages=ceil(total / page_size) if total else 0,
    )


@router.get("/{case_id}", response_model=FollowUpCaseResponse)
def get_case(case_id: int, db: DbSession) -> FollowUpCaseResponse:
    try:
        return _response(FollowUpCaseService().get(db, case_id))
    except FollowUpCaseNotFoundError as exc:
        raise HTTPException(404, "Follow-up case not found") from exc


@router.patch("/{case_id}", response_model=FollowUpCaseResponse)
def update_case(case_id: int, payload: FollowUpCaseUpdate, db: DbSession) -> FollowUpCaseResponse:
    try:
        FollowUpCaseService().update(db, case_id, payload.model_dump(exclude_unset=True))
        return _response(FollowUpCaseService().get(db, case_id))
    except FollowUpCaseNotFoundError as exc:
        raise HTTPException(404, "Follow-up case not found") from exc
    except FollowUpCaseCompletedError as exc:
        raise HTTPException(409, "Completed case must be reopened explicitly before editing") from exc
    except FollowUpResponsibleNotFoundError as exc:
        raise HTTPException(404, "Responsible user not found") from exc


@router.patch("/{case_id}/status", response_model=FollowUpCaseResponse)
def change_status(case_id: int, payload: FollowUpCaseStatusUpdate, db: DbSession) -> FollowUpCaseResponse:
    try:
        FollowUpCaseService().change_status(db, case_id, payload.status, payload.reopen)
        return _response(FollowUpCaseService().get(db, case_id))
    except FollowUpCaseNotFoundError as exc:
        raise HTTPException(404, "Follow-up case not found") from exc
    except InvalidFollowUpTransitionError as exc:
        raise HTTPException(409, "Invalid follow-up case status transition") from exc

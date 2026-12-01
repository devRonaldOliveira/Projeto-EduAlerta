from datetime import datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.follow_up_case import FollowUpCase, FollowUpStatus
from app.models.student import Student
from app.repositories.follow_up_case_repository import FollowUpCaseRepository
from app.repositories.student_repository import StudentRepository
from app.repositories.user_repository import UserRepository


class FollowUpCaseNotFoundError(Exception):
    pass


class FollowUpStudentNotFoundError(Exception):
    pass


class FollowUpResponsibleNotFoundError(Exception):
    pass


class ActiveFollowUpCaseExistsError(Exception):
    pass


class FollowUpCaseCompletedError(Exception):
    pass


class InvalidFollowUpTransitionError(Exception):
    pass


class FollowUpCaseService:
    def __init__(
        self,
        repository: FollowUpCaseRepository | None = None,
        student_repository: StudentRepository | None = None,
        user_repository: UserRepository | None = None,
    ) -> None:
        self.repository = repository or FollowUpCaseRepository()
        self.student_repository = student_repository or StudentRepository()
        self.user_repository = user_repository or UserRepository()

    def _validate_references(self, db: Session, student_id: int, responsible_user_id: int | None) -> None:
        if self.student_repository.get_by_id(db, student_id) is None:
            raise FollowUpStudentNotFoundError
        if responsible_user_id is not None:
            user = self.user_repository.get_by_id(db, responsible_user_id)
            if user is None or not user.is_active:
                raise FollowUpResponsibleNotFoundError

    def create(self, db: Session, *, student_id: int, title: str, description: str | None,
               priority, responsible_user_id: int | None) -> FollowUpCase:
        # Lock the student row when supported by the database to serialize active-case checks.
        student = db.get(Student, student_id, with_for_update=True)
        if student is None:
            raise FollowUpStudentNotFoundError
        self._validate_references(db, student_id, responsible_user_id)
        if self.repository.get_active_for_student(db, student_id) is not None:
            raise ActiveFollowUpCaseExistsError
        case = FollowUpCase(
            student_id=student_id,
            responsible_user_id=responsible_user_id,
            title=title,
            description=description,
            priority=priority,
            status=FollowUpStatus.PENDING,
            opened_at=datetime.now(),
            completed_at=None,
        )
        self.repository.add(db, case)
        try:
            db.commit()
            db.refresh(case)
        except IntegrtyError:
            db.rollback()
            raise
        return case

    def get(self, db: Session, case_id: int):
        row = self.repository.get_by_id(db, case_id)
        if row is None:
            raise FollowUpCaseNotFoundError
        return row

    def list(self, db: Session, **filters):
        return self.repository.list_filtered(db, **filters)

    def update(self, db: Session, case_id: int, changes: dict[str, object]):
        row = self.repository.get_by_id(db, case_id)
        if row is None:
            raise FollowUpCaseNotFoundError
        case = row[0]
        if case.status == FollowUpStatus.COMPLETED:
            raise FollowUpCaseCompletedError
        responsible = changes.get("responsible_user_id")
        if responsible is not None:
            self._validate_references(db, case.student_id, int(responsible))
        for field, value in changes.items():
            setattr(case, field, value)
        try:
            db.commit()
            db.refresh(case)
        except IntegrityError:
            db.rollback()
            raise
        return case

    def change_status(self, db: Session, case_id: int, new_status: FollowUpStatus, reopen: bool):
        row = self.repository.get_by_id(db, case_id)
        if row is None:
            raise FollowUpCaseNotFoundError
        case = row[0]
        current = case.status
        valid = (
            (current == FollowUpStatus.PENDING and new_status == FollowUpStatus.IN_PROGRESS)
            or (current == FollowUpStatus.IN_PROGRESS and new_status == FollowUpStatus.COMPLETED)
            or (current == FollowUpStatus.COMPLETED and new_status == FollowUpStatus.PENDING and reopen)
        )
        if not valid:
            raise InvalidFollowUpTransitionError
        case.status = new_status
        case.completed_at = datetime.now() if new_status == FollowUpStatus.COMPLETED else None
        db.commit()
        db.refresh(case)
        return case

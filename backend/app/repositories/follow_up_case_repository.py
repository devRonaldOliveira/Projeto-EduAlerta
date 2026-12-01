from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.class_model import Class
from app.models.follow_up_case import FollowUpCase, FollowUpStatus
from app.models.student import Student
from app.models.user import User


class FollowUpCaseRepository:
    """Consultas e persistência dos casos de acompanhamento."""

    def _statement(self):
        return (
            select(
                FollowUpCase,
                Student.name.label("student_name"),
                Student.enrollment_code,
                Student.class_id,
                Class.name.label("class_name"),
                User.name.label("responsible_user_name"),
            )
            .join(Student, Student.id == FollowUpCase.student_id)
            .outerjoin(Class, Class.id == Student.class_id)
            .outerjoin(User, User.id == FollowUpCase.responsible_user_id)
        )

    def get_by_id(self, db: Session, case_id: int):
        return db.execute(
            self._statement().where(FollowUpCase.id == case_id)
        ).first()

    def get_active_for_student(self, db: Session, student_id: int) -> FollowUpCase | None:
        return db.scalar(
            select(FollowUpCase).where(
                FollowUpCase.student_id == student_id,
                FollowUpCase.status.in_((FollowUpStatus.PENDING, FollowUpStatus.IN_PROGRESS)),
            )
        )

    def add(self, db: Session, case: FollowUpCase) -> FollowUpCase:
        db.add(case)
        return case

    def list_filtered(
        self,
        db: Session,
        *,
        page: int,
        page_size: int,
        status: FollowUpStatus | None,
        priority: str | None,
        student_id: int | None,
        responsible_user_id: int | None,
        search: str | None,
    ) -> tuple[list, int]:
        filters = []
        if status is not None:
            filters.append(FollowUpCase.status == status)
        if priority is not None:
            filters.append(FollowUpCase.priority == priority)
        if student_id is not None:
            filters.append(FollowUpCase.student_id == student_id)
        if responsible_user_id is not None:
            filters.append(FollowUpCase.responsible_user_id == responsible_user_id)
        if search:
            term = f"%{search}%"
            filters.append(or_(Student.name.ilike(term), Student.enrollment_code.ilike(term)))

        base = (
            select(FollowUpCase.id)
            .join(Student, Student.id == FollowUpCase.student_id)
            .where(*filters)
        )
        total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
        rows = db.execute(
            self._statement()
            .where(*filters)
            .order_by(FollowUpCase.opened_at.desc(), FollowUpCase.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
        return rows, int(total)

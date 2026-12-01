
from datetime import date, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.student_class_history import StudentClassHistory
from app.models.student import Student
from app.repositories.student_repository import StudentRepository
from app.services.attendance_query_service import AttendanceQueryService


class DuplicateEnrollmentCodeError(Exception):
    """Indica que a matrícula já existe."""


class ClassNotFoundError(Exception):
    """Indica que a turma informada não existe."""


class StudentNotFoundError(Exception):
    """Indica que o estudante não existe."""


class StudentService:
    """Coordena operações de estudantes."""

    def __init__(
        self,
        repository: StudentRepository | None = None,
        attendance_query_service: AttendanceQueryService | None = None,
    ) -> None:
        self.repository = repository or StudentRepository()
        self.attendance_query_service = (
            attendance_query_service or AttendanceQueryService()
        )

    def get_student(
        self,
        db: Session,
        student_id: int,
    ) -> Student | None:
        return self.repository.get_by_id(db, student_id)

    def list_students(
        self,
        db: Session,
        *,
        page: int,
        page_size: int,
        class_id: int | None,
        is_active: bool | None,
        search: str | None,
    ) -> tuple[list[dict[str, object]], int]:
        """Lista estudantes com turma e frequência do ano atual."""

        students_with_class, total = (
            self.repository.list_filtered_with_class(
                db,
                page=page,
                page_size=page_size,
                class_id=class_id,
                is_active=is_active,
                search=search,
            )
        )

        today = date.today()
        year_start = date(today.year, 1, 1)

        attendance_summaries = (
            self.attendance_query_service.student_list_summaries(
                db,
                start_date=year_start,
                end_date=today,
            )
        )

        items: list[dict[str, object]] = []

        for student, class_name in students_with_class:
            attendance = attendance_summaries.get(
                student.id,
                {
                    "attendance_percentage": None,
                    "classification": "Sem dados",
                    "risk": "Sem dados",
                    "consecutive_absence_records": 0,
                },
            )

            items.append(
                {
                    "id": student.id,
                    "name": student.name,
                    "enrollment_code": student.enrollment_code,
                    "class_id": student.class_id,
                    "class_name": class_name,
                    "birth_date": student.birth_date,
                    "guardian_name": student.guardian_name,
                    "guardian_contact": student.guardian_contact,
                    "is_active": student.is_active,
                    "created_at": student.created_at,
                    **attendance,
                }
            )

        return items, total

    def create_student(
        self,
        db: Session,
        *,
        name: str,
        enrollment_code: str,
        class_id: int | None,
        birth_date: date | None,
        guardian_name: str | None,
        guardian_contact: str | None,
        is_active: bool,
    ) -> Student:
        if self.repository.get_by_enrollment_code(
            db,
            enrollment_code,
        ) is not None:
            raise DuplicateEnrollmentCodeError

        if class_id is not None and not self.repository.class_exists(
            db,
            class_id,
        ):
            raise ClassNotFoundError

        student = Student(
            name=name,
            enrollment_code=enrollment_code,
            class_id=class_id,
            birth_date=birth_date,
            guardian_name=guardian_name,
            guardian_contact=guardian_contact,
            is_active=is_active,
            created_at=datetime.now(),
        )

        self.repository.add(db, student)

        try:
            db.flush()

            if class_id is not None:
                db.add(
                    StudentClassHistory(
                        student_id=student.id,
                        class_id=class_id,
                        start_date=date.today(),
                        end_date=None,
                    )
                )

            db.commit()
            db.refresh(student)

        except IntegrityError as exc:
            db.rollback()
            raise DuplicateEnrollmentCodeError from exc

        return student

    def update_student(
        self,
        db: Session,
        student_id: int,
        changes: dict[str, object],
    ) -> Student:
        student = self.repository.get_by_id(db, student_id)

        if student is None:
            raise StudentNotFoundError

        if "enrollment_code" in changes:
            existing = self.repository.get_by_enrollment_code(
                db,
                str(changes["enrollment_code"]),
            )

            if existing is not None and existing.id != student_id:
                raise DuplicateEnrollmentCodeError

        for field, value in changes.items():
            setattr(student, field, value)

        try:
            db.commit()
            db.refresh(student)

        except IntegrityError as exc:
            db.rollback()
            raise DuplicateEnrollmentCodeError from exc

        return student

    def deactivate_student(
        self,
        db: Session,
        student_id: int,
    ) -> Student:
        student = self.repository.get_by_id(db, student_id)

        if student is None:
            raise StudentNotFoundError

        student.is_active = False

        db.commit()
        db.refresh(student)

        return student

"""Insere dados fictícios idempotentes para demonstração local do EduAlerta.

Execute a partir de ``backend`` com o ambiente virtual ativo:

    python -m scripts.seed_demo_data

O script usa somente a configuração do ``backend/.env`` e não cria turmas,
usuários ou qualquer alteração de schema.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import select

from app.database.connection import SessionLocal
from app.models.attendance_record import AttendanceRecord
from app.models.class_model import Class
from app.models.follow_up_case import FollowUpCase, FollowUpPriority, FollowUpStatus
from app.models.intervention import Intervention
from app.models.next_action import NextAction, NextActionStatus
from app.models.student import Student
from app.models.student_class_history import StudentClassHistory
from app.models.user import User


DEMO_PREFIX = "DEMO-2026-"
HISTORY_START = date(2026, 2, 2)
ATTENDANCE_DATES = (date(2026, 10, 10), date(2026, 10, 20))


def build_demo_students() -> list[dict[str, object]]:
    names = [
        "Alice Martins",
        "Bruno Carvalho",
        "Clara Nogueira",
        "Diego Barros",
        "Elisa Moreira",
        "Felipe Andrade",
        "Gisele Rocha",
        "Henrique Castro",
        "Isabela Freitas",
        "João Viana",
        "Karina Lopes",
        "Leonardo Ramos",
        "Manuela Duarte",
        "Nicolas Teixeira",
        "Olivia Campos",
        "Paulo Farias",
        "Quitéria Melo",
        "Renato Pires",
        "Sofia Batista",
        "Thiago Correia",
    ]

    rows: list[dict[str, object]] = []
    for index, name in enumerate(names, start=1):
        if index <= 8:
            profile = "regular"
            attendance = ((10, 10), (10, 9))
        elif index <= 14:
            profile = "atencao"
            attendance = ((10, 7), (10, 7))
        else:
            profile = "alto"
            attendance = ((10, 5), (10, 5))

        rows.append(
            {
                "name": name,
                "enrollment_code": f"{DEMO_PREFIX}{index:03d}",
                "birth_date": date(2012, 1, 15) + timedelta(days=index * 17),
                "profile": profile,
                "attendance": attendance,
            }
        )
    return rows


def find_responsible_user(session) -> User | None:
    users = session.scalars(select(User).where(User.is_active.is_(True))).all()
    allowed_roles = {"coordenador", "coordenadora"}
    return next(
        (user for user in users if user.role.strip().lower() in allowed_roles),
        None,
    )


def ensure_student(session, data: dict[str, object], class_id: int) -> tuple[Student, bool]:
    student = session.scalar(
        select(Student).where(
            Student.enrollment_code == data["enrollment_code"]
        )
    )
    if student is not None:
        return student, False

    student = Student(
        name=str(data["name"]),
        enrollment_code=str(data["enrollment_code"]),
        class_id=class_id,
        birth_date=data["birth_date"],
        guardian_name=None,
        guardian_contact=None,
        is_active=True,
        created_at=datetime.now(),
    )
    session.add(student)
    session.flush()
    return student, True


def ensure_history(session, student_id: int, class_id: int) -> int:
    existing = session.scalar(
        select(StudentClassHistory).where(
            StudentClassHistory.student_id == student_id,
            StudentClassHistory.class_id == class_id,
            StudentClassHistory.start_date == HISTORY_START,
        )
    )
    if existing is not None:
        return 0

    session.add(
        StudentClassHistory(
            student_id=student_id,
            class_id=class_id,
            start_date=HISTORY_START,
            end_date=None,
        )
    )
    return 1


def ensure_attendance(
    session,
    student_id: int,
    attendance: tuple[tuple[int, int], tuple[int, int]],
    recorded_by: int | None,
) -> int:
    inserted = 0
    for record_date, (scheduled, attended) in zip(ATTENDANCE_DATES, attendance):
        existing = session.scalar(
            select(AttendanceRecord).where(
                AttendanceRecord.student_id == student_id,
                AttendanceRecord.record_date == record_date,
            )
        )
        if existing is not None:
            continue

        session.add(
            AttendanceRecord(
                student_id=student_id,
                record_date=record_date,
                classes_scheduled=scheduled,
                classes_attended=attended,
                notes="Registro fictício para demonstração.",
                recorded_by=recorded_by,
                created_at=datetime.now(),
            )
        )
        inserted += 1
    return inserted


def ensure_follow_up_data(
    session,
    student: Student,
    profile: str,
    responsible_user: User | None,
    position: int,
) -> tuple[int, int, int]:
    if responsible_user is None or profile not in {"atencao", "alto"}:
        return 0, 0, 0

    priority = FollowUpPriority.MEDIA if profile == "atencao" else FollowUpPriority.ALTA
    title = f"Demonstração de acompanhamento - {student.enrollment_code}"
    case = session.scalar(
        select(FollowUpCase).where(
            FollowUpCase.student_id == student.id,
            FollowUpCase.title == title,
        )
    )
    case_inserted = 0
    if case is None:
        case = FollowUpCase(
            student_id=student.id,
            responsible_user_id=responsible_user.id,
            title=title,
            description="Caso fictício criado para demonstração do acompanhamento.",
            status=(
                FollowUpStatus.IN_PROGRESS
                if position % 2 == 0
                else FollowUpStatus.PENDING
            ),
            priority=priority,
            opened_at=datetime.now(),
            completed_at=None,
        )
        session.add(case)
        session.flush()
        case_inserted = 1

    intervention_type = "Demonstração - contato com a família"
    intervention = session.scalar(
        select(Intervention).where(
            Intervention.follow_up_case_id == case.id,
            Intervention.type == intervention_type,
        )
    )
    intervention_inserted = 0
    if intervention is None:
        session.add(
            Intervention(
                follow_up_case_id=case.id,
                responsible_user_id=responsible_user.id,
                type=intervention_type,
                description="Intervenção fictícia registrada para demonstração.",
                performed_at=datetime.now(),
            )
        )
        intervention_inserted = 1

    action_description = (
        f"Demonstração - revisar acompanhamento de {student.enrollment_code}"
    )
    next_action = session.scalar(
        select(NextAction).where(
            NextAction.follow_up_case_id == case.id,
            NextAction.description == action_description,
        )
    )
    next_action_inserted = 0
    if next_action is None:
        session.add(
            NextAction(
                follow_up_case_id=case.id,
                responsible_user_id=responsible_user.id,
                description=action_description,
                due_date=date.today() + timedelta(days=30 + position),
                status=NextActionStatus.PENDING,
                created_at=datetime.now(),
            )
        )
        next_action_inserted = 1

    return case_inserted, intervention_inserted, next_action_inserted


def main() -> None:
    demo_students = build_demo_students()
    summary = {
        "students_inserted": 0,
        "student_class_history_inserted": 0,
        "attendance_inserted": 0,
        "follow_up_cases_inserted": 0,
        "interventions_inserted": 0,
        "next_actions_inserted": 0,
    }

    with SessionLocal.begin() as session:
        classes = session.scalars(
            select(Class).where(Class.active.is_(True)).order_by(Class.id)
        ).all()
        if not classes:
            raise RuntimeError(
                "Nenhuma turma ativa foi encontrada; a carga não criou estruturas novas."
            )

        responsible_user = find_responsible_user(session)
        print(f"Turmas ativas encontradas: {len(classes)}")
        if responsible_user is None:
            print(
                "Nenhum usuário coordenador ativo encontrado; "
                "casos, intervenções e próximas ações não serão criados."
            )
        else:
            print(f"Usuário responsável: {responsible_user.id}")

        for position, data in enumerate(demo_students, start=1):
            class_item = classes[(position - 1) % len(classes)]
            student, inserted = ensure_student(session, data, class_item.id)
            if inserted:
                summary["students_inserted"] += 1

            summary["student_class_history_inserted"] += ensure_history(
                session, student.id, class_item.id
            )
            summary["attendance_inserted"] += ensure_attendance(
                session,
                student.id,
                data["attendance"],
                responsible_user.id if responsible_user else None,
            )
            case_count, intervention_count, action_count = ensure_follow_up_data(
                session,
                student,
                str(data["profile"]),
                responsible_user,
                position,
            )
            summary["follow_up_cases_inserted"] += case_count
            summary["interventions_inserted"] += intervention_count
            summary["next_actions_inserted"] += action_count

    print("Carga de demonstração concluída:")
    for key, value in summary.items():
        print(f"  {key}: {value}")


if __name__ == "__main__":
    main()

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.intervention import Intervention
from app.models.user import User


class InterventionRepository:
    """Consultas e persistência das intervenções de um caso."""

    def list_for_case(self, db: Session, follow_up_case_id: int) -> list[Intervention]:
        statement = (
            select(Intervention, User.name.label("responsible_user_name"))
            .join(User, User.id == Intervention.responsible_user_id)
            .where(Intervention.follow_up_case_id == follow_up_case_id)
            .order_by(Intervention.performed_at.desc(), Intervention.id.desc())
        )
        return list(db.execute(statement).all())

    def add(self, db: Session, intervention: Intervention) -> Intervention:
        db.add(intervention)
        return intervention

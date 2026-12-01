from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.next_action import NextAction
from app.models.user import User


class NextActionRepository:
    """Consultas e persistência das próximas ações de um caso."""

    def list_for_case(self, db: Session, follow_up_case_id: int) -> list:
        statement = (
            select(NextAction, User.name.label("responsible_user_name"))
            .outerjoin(User, User.id == NextAction.responsible_user_id)
            .where(NextAction.follow_up_case_id == follow_up_case_id)
            .order_by(NextAction.due_date.asc(), NextAction.id.asc())
        )
        return list(db.execute(statement).all())

    def get_by_id(self, db: Session, action_id: int):
        statement = (
            select(NextAction, User.name.label("responsible_user_name"))
            .outerjoin(User, User.id == NextAction.responsible_user_id)
            .where(NextAction.id == action_id)
        )
        return db.execute(statement).first()

    def add(self, db: Session, action: NextAction) -> NextAction:
        db.add(action)
        return action

from datetime import date, datetime

from sqlalchemy.orm import Session

from app.models.follow_up_case import FollowUpStatus
from app.models.next_action import NextAction, NextActionStatus
from app.models.user import User
from app.repositories.follow_up_case_repository import FollowUpCaseRepository
from app.repositories.next_action_repository import NextActionRepository


class NextActionCaseNotFoundError(Exception):
    """Indica que o caso de acompanhamento não existe."""


class NextActionNotFoundError(Exception):
    """Indica que a próxima ação não existe."""


class NextActionCaseCompletedError(Exception):
    """Indica que o caso está concluído e não aceita nova ação."""


class NextActionDueDateError(Exception):
    """Indica que a data prevista é anterior à data atual."""


class NextActionService:
    """Coordena criação, consulta e atualização de próximas ações."""

    def __init__(
        self,
        repository: NextActionRepository | None = None,
        case_repository: FollowUpCaseRepository | None = None,
    ) -> None:
        self.repository = repository or NextActionRepository()
        self.case_repository = case_repository or FollowUpCaseRepository()

    def create(
        self,
        db: Session,
        *,
        follow_up_case_id: int,
        responsible_user: User,
        description: str,
        due_date: date,
    ) -> NextAction:
        case = self.case_repository.get_by_id(db, follow_up_case_id)
        if case is None:
            raise NextActionCaseNotFoundError
        if case[0].status == FollowUpStatus.COMPLETED:
            raise NextActionCaseCompletedError
        if due_date < date.today():
            raise NextActionDueDateError

        action = NextAction(
            follow_up_case_id=follow_up_case_id,
            responsible_user_id=responsible_user.id,
            description=description,
            due_date=due_date,
            status=NextActionStatus.PENDING,
            created_at=datetime.now(),
        )
        self.repository.add(db, action)
        db.commit()
        db.refresh(action)
        return action

    def list_for_case(self, db: Session, follow_up_case_id: int):
        if self.case_repository.get_by_id(db, follow_up_case_id) is None:
            raise NextActionCaseNotFoundError
        return self.repository.list_for_case(db, follow_up_case_id)

    def update_status(
        self,
        db: Session,
        *,
        action_id: int,
        status: NextActionStatus,
    ):
        row = self.repository.get_by_id(db, action_id)
        if row is None:
            raise NextActionNotFoundError
        action = row[0]
        if status not in {NextActionStatus.COMPLETED, NextActionStatus.CANCELLED}:
            raise ValueError("Only completed or cancelled status is allowed")
        action.status = status
        db.commit()
        db.refresh(action)
        return action

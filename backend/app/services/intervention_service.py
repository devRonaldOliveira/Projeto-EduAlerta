from datetime import datetime

from sqlalchemy.orm import Session

from app.models.follow_up_case import FollowUpStatus
from app.models.intervention import Intervention
from app.models.user import User
from app.repositories.follow_up_case_repository import FollowUpCaseRepository
from app.repositories.intervention_repository import InterventionRepository


class InterventionCaseNotFoundError(Exception):
    """Indica que o caso de acompanhamento não existe."""


class InterventionCaseCompletedError(Exception):
    """Indica que o caso está concluído e não aceita novas intervenções."""


class InterventionService:
    """Coordena o registro e a consulta de intervenções."""

    def __init__(
        self,
        repository: InterventionRepository | None = None,
        case_repository: FollowUpCaseRepository | None = None,
    ) -> None:
        self.repository = repository or InterventionRepository()
        self.case_repository = case_repository or FollowUpCaseRepository()

    def create(
        self,
        db: Session,
        *,
        follow_up_case_id: int,
        responsible_user: User,
        intervention_type: str,
        description: str,
    ) -> Intervention:
        case = self.case_repository.get_by_id(db, follow_up_case_id)
        if case is None:
            raise InterventionCaseNotFoundError
        case_entity = case[0]
        if case_entity.status == FollowUpStatus.COMPLETED:
            raise InterventionCaseCompletedError

        intervention = Intervention(
            follow_up_case_id=follow_up_case_id,
            responsible_user_id=responsible_user.id,
            type=intervention_type,
            description=description,
            performed_at=datetime.now(),
        )
        self.repository.add(db, intervention)
        db.commit()
        db.refresh(intervention)
        return intervention

    def list_for_case(self, db: Session, follow_up_case_id: int):
        if self.case_repository.get_by_id(db, follow_up_case_id) is None:
            raise InterventionCaseNotFoundError
        return self.repository.list_for_case(db, follow_up_case_id)

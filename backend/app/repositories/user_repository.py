
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User


class UserRepository:
    """Encapsula consultas de usuários no banco existente."""

    def get_by_email(self, db: Session, email: str) -> User | None:
        statement = select(User).where(User.email == email)
        return db.scalar(statement)

    def get_by_id(self, db: Session, user_id: int) -> User | None:
        return db.get(User, user_id)

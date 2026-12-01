from sqlalchemy.orm import Session

from app.core.security import create_access_token, verify_password
from app.models.user import User
from app.repositories.user_repository import UserRepository


class InvalidCredentialsError(Exception):
    """Indica credenciais inválidas ou usuário inativo."""


class AuthService:
    """Coordena a autenticação do usuário."""

    def __init__(
        self,
        repository: UserRepository | None = None,
    ) -> None:
        self.repository = repository or UserRepository()

    def authenticate(
        self,
        db: Session,
        *,
        email: str,
        password: str,
    ) -> tuple[User, str]:
        user = self.repository.get_by_email(db, email)

        if user is None:
            raise InvalidCredentialsError

        if not user.is_active:
            raise InvalidCredentialsError

        if not verify_password(password, user.password_hash):
            raise InvalidCredentialsError

        access_token = create_access_token(user.id)

        return user, access_token

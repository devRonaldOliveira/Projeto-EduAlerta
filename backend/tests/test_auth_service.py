
from types import SimpleNamespace

import pytest

from app.services import auth_service
from app.services.auth_service import (
    AuthService,
    InvalidCredentialsError,
)


class FakeUserRepository:
    def __init__(self, user=None):
        self.user = user

    def get_by_email(self, db, email):
        return self.user


@pytest.fixture
def active_user():
    return SimpleNamespace(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        password_hash="hash_de_teste",
        role="coordinator",
        is_active=True,
    )


def test_authenticate_success(monkeypatch, active_user):
    repository = FakeUserRepository(active_user)
    service = AuthService(repository=repository)

    monkeypatch.setattr(
        auth_service,
        "verify_password",
        lambda password, password_hash: True,
    )

    monkeypatch.setattr(
        auth_service,
        "create_access_token",
        lambda user_id: "token-de-teste",
    )

    user, token = service.authenticate(
        db=None,
        email="coordenador@edualerta.com",
        password="SenhaSegura123!",
    )

    assert user.id == 1
    assert user.email == "coordenador@edualerta.com"
    assert token == "token-de-teste"


def test_authenticate_user_not_found():
    repository = FakeUserRepository(user=None)
    service = AuthService(repository=repository)

    with pytest.raises(InvalidCredentialsError):
        service.authenticate(
            db=None,
            email="inexistente@edualerta.com",
            password="SenhaSegura123!",
        )


def test_authenticate_inactive_user(active_user):
    active_user.is_active = False

    repository = FakeUserRepository(active_user)
    service = AuthService(repository=repository)

    with pytest.raises(InvalidCredentialsError):
        service.authenticate(
            db=None,
            email=active_user.email,
            password="SenhaSegura123!",
        )


def test_authenticate_incorrect_password(monkeypatch, active_user):
    repository = FakeUserRepository(active_user)
    service = AuthService(repository=repository)

    monkeypatch.setattr(
        auth_service,
        "verify_password",
        lambda password, password_hash: False,
    )

    with pytest.raises(InvalidCredentialsError):
        service.authenticate(
            db=None,
            email=active_user.email,
            password="SenhaErrada123!",
        )

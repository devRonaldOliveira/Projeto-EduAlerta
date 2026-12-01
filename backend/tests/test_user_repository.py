
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.models.user import User
from app.repositories.user_repository import UserRepository


@pytest.fixture
def db():
    """Cria um banco SQLite temporário para os testes."""

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(engine)

    with Session(engine) as session:
        yield session

    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def repository():
    return UserRepository()


@pytest.fixture
def coordinator(db):
    """Cria um coordenador de exemplo para os testes."""

    user = User(
        name="Coordenador",
        email="coordenador@edualerta.com",
        password_hash="hash_de_teste",
        role="coordinator",
        is_active=True,
        created_at=datetime.now(),
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return user


def test_get_by_email_returns_user(db, repository, coordinator):
    result = repository.get_by_email(
        db,
        "coordenador@edualerta.com",
    )

    assert result is not None
    assert result.id == coordinator.id
    assert result.email == "coordenador@edualerta.com"


def test_get_by_email_returns_none_when_user_does_not_exist(
    db,
    repository,
):
    result = repository.get_by_email(
        db,
        "inexistente@edualerta.com",
    )

    assert result is None


def test_get_by_id_returns_user(db, repository, coordinator):
    result = repository.get_by_id(db, coordinator.id)

    assert result is not None
    assert result.id == coordinator.id
    assert result.name == "Coordenador"


def test_get_by_id_returns_none_when_user_does_not_exist(
    db,
    repository,
):
    result = repository.get_by_id(db, 999)

    assert result is None

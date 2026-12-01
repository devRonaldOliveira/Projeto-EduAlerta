import pytest

from app.core.dependencies import get_current_user
from app.main import app
from app.models.user import User


@pytest.fixture
def authenticated_user():
    original_overrides = app.dependency_overrides.copy()

    user = User(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        password_hash="hash-de-teste",
        role="coordenador",
        is_active=True,
    )

    app.dependency_overrides[get_current_user] = lambda: user

    yield user

    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)
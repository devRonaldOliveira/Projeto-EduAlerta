
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.api.routes import auth as auth_routes
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.services.auth_service import InvalidCredentialsError


@pytest.fixture
def client():
    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = lambda: None

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)


def test_login_success(client, monkeypatch):
    user = SimpleNamespace(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        role="coordinator",
    )

    class FakeAuthService:
        def authenticate(self, db, *, email, password):
            assert email == "coordenador@edualerta.com"
            assert password == "SenhaSegura123!"
            return user, "token-de-teste"

    monkeypatch.setattr(auth_routes, "AuthService", FakeAuthService)

    monkeypatch.setattr(
        auth_routes,
        "get_settings",
        lambda: SimpleNamespace(
            access_token_expire_minutes=30,
            app_env="development",
        ),
    )

    response = client.post(
        "/auth/login",
        json={
            "email": "coordenador@edualerta.com",
            "password": "SenhaSegura123!",
        },
    )

    assert response.status_code == 200

    # Verifica se o token foi armazenado no cookie.
    assert response.cookies.get("access_token") == "token-de-teste"

    # Verifica as configurações de segurança do cookie.
    set_cookie = response.headers["set-cookie"].lower()
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie

    # Verifica os dados retornados no JSON.
    data = response.json()

    assert data["expires_in"] == 1800
    assert data["user"]["id"] == 1
    assert data["user"]["name"] == "Coordenador"
    assert data["user"]["email"] == "coordenador@edualerta.com"
    assert data["user"]["role"] == "coordinator"

    # O token não deve ser exposto no JSON.
    assert "access_token" not in data
    assert "token_type" not in data
    assert "password_hash" not in data["user"]


def test_login_invalid_credentials(client, monkeypatch):
    class FakeAuthService:
        def authenticate(self, db, *, email, password):
            raise InvalidCredentialsError

    monkeypatch.setattr(auth_routes, "AuthService", FakeAuthService)

    response = client.post(
        "/auth/login",
        json={
            "email": "coordenador@edualerta.com",
            "password": "SenhaErrada123!",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_invalid_payload(client):
    response = client.post(
        "/auth/login",
        json={"email": "coordenador@edualerta.com"},
    )

    assert response.status_code == 422


def test_get_me_returns_authenticated_user(client):
    user = SimpleNamespace(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        role="coordinator",
    )

    app.dependency_overrides[get_current_user] = lambda: user

    response = client.get("/auth/me")

    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "name": "Coordenador",
        "email": "coordenador@edualerta.com",
        "role": "coordinator",
    }

    assert "password_hash" not in response.json()


def test_logout_removes_access_token_cookie(client):
    response = client.post(
        "/auth/logout",
        cookies={"access_token": "token-de-teste"},
    )

    assert response.status_code == 204

    set_cookie = response.headers["set-cookie"].lower()

    assert "access_token=" in set_cookie
    assert "max-age=0" in set_cookie

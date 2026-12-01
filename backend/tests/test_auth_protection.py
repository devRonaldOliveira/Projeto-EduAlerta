
from fastapi.testclient import TestClient

from app.main import app
from app.core.dependencies import get_current_user


client = TestClient(app)


def test_students_route_rejects_request_without_token():
    response = client.get("/students")

    assert response.status_code == 401


def test_classes_route_rejects_request_without_token():
    response = client.get("/classes")

    assert response.status_code == 401


def test_attendance_route_rejects_request_without_token():
    response = client.get("/attendance")

    assert response.status_code == 401


def test_student_attendance_route_rejects_request_without_token():
    response = client.get("/students/1/attendance/summary")

    assert response.status_code == 401


def test_classes_route_accepts_authenticated_user(authenticated_user):
    response = client.get("/classes")

    # O usuário está autenticado. A resposta não deve ser 401.
    # O banco pode não estar configurado neste teste.
    assert response.status_code != 401

def test_students_route_rejects_inactive_user(monkeypatch):
    from types import SimpleNamespace
    from datetime import datetime, timedelta, timezone

    from pydantic import SecretStr

    from app.core import security
    from app.core.dependencies import get_db
    from app.models.user import User
    from app.repositories.user_repository import UserRepository

    settings = SimpleNamespace(
        jwt_secret_key=SecretStr("chave-secreta-para-testes"),
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )

    monkeypatch.setattr(
        security,
        "get_settings",
        lambda: settings,
    )

    token = security.create_access_token(user_id=10)

    inactive_user = User(
        id=10,
        name="Usuário Inativo",
        email="inativo@edualerta.com",
        password_hash="hash-de-teste",
        role="coordinator",
        is_active=False,
    )

    monkeypatch.setattr(
        UserRepository,
        "get_by_id",
        lambda self, db, user_id: inactive_user,
    )

    app.dependency_overrides[get_db] = lambda: object()

    try:
        response = client.get(
            "/students",
            headers={"Authorization": f"Bearer {token}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 401
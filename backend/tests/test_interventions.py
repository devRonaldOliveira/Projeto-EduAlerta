"""Testes do registro e da consulta de intervenções."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.main import app
from app.models.follow_up_case import FollowUpStatus
from app.models.user import User
from app.services.intervention_service import (
    InterventionCaseCompletedError,
    InterventionCaseNotFoundError,
    InterventionService,
)

pytestmark = pytest.mark.usefixtures("authenticated_user")


class FakeDb:
    def __init__(self):
        self.commits = 0

    def add(self, value):
        value.id = 8

    def commit(self):
        self.commits += 1

    def refresh(self, value):
        return None


class FakeCaseRepository:
    def __init__(self, status=FollowUpStatus.PENDING):
        self.case = SimpleNamespace(id=4, status=status)

    def get_by_id(self, db, case_id):
        if case_id != self.case.id:
            return None
        return (self.case, "Ana", "MAT-001", 2, "5º A", "Coordenação")


class FakeInterventionRepository:
    def __init__(self):
        self.items = []

    def add(self, db, intervention):
        intervention.id = 8
        self.items.append(intervention)

    def list_for_case(self, db, case_id):
        return [(item, "Coordenador") for item in self.items if item.follow_up_case_id == case_id]


def make_service(case_status=FollowUpStatus.PENDING):
    repository = FakeInterventionRepository()
    service = InterventionService(
        repository=repository,
        case_repository=FakeCaseRepository(case_status),
    )
    return service, repository


def coordinator() -> User:
    return User(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        password_hash="hash",
        role="coordenador",
        is_active=True,
    )


def test_create_intervention_uses_authenticated_user_and_current_time():
    service, repository = make_service()

    intervention = service.create(
        FakeDb(),
        follow_up_case_id=4,
        responsible_user=coordinator(),
        intervention_type="Contato com responsável",
        description="Responsável contatado.",
    )

    assert intervention.id == 8
    assert intervention.follow_up_case_id == 4
    assert intervention.responsible_user_id == 1
    assert intervention.performed_at <= datetime.now()
    assert repository.items == [intervention]


def test_create_intervention_rejects_missing_case():
    service, _ = make_service()

    with pytest.raises(InterventionCaseNotFoundError):
        service.create(
            FakeDb(),
            follow_up_case_id=99,
            responsible_user=coordinator(),
            intervention_type="Contato",
            description="Registro",
        )


def test_create_intervention_rejects_completed_case():
    service, _ = make_service(FollowUpStatus.COMPLETED)

    with pytest.raises(InterventionCaseCompletedError):
        service.create(
            FakeDb(),
            follow_up_case_id=4,
            responsible_user=coordinator(),
            intervention_type="Contato",
            description="Registro",
        )


def test_list_interventions_returns_only_case_items():
    service, repository = make_service()
    db = FakeDb()
    service.create(
        db,
        follow_up_case_id=4,
        responsible_user=coordinator(),
        intervention_type="Visita",
        description="Visita realizada.",
    )

    rows = service.list_for_case(db, 4)

    assert len(rows) == 1
    assert rows[0][0].type == "Visita"
    assert repository.items[0].follow_up_case_id == 4


def test_create_endpoint_uses_authenticated_coordinator(monkeypatch):
    created = SimpleNamespace(
        id=8,
        follow_up_case_id=4,
        responsible_user_id=1,
        type="Visita",
        description="Visita realizada.",
        performed_at=datetime(2026, 1, 10, 10, 0),
    )

    class FakeService:
        def create(self, db, **kwargs):
            assert kwargs["follow_up_case_id"] == 4
            assert kwargs["responsible_user"].id == 1
            return created

    monkeypatch.setattr("app.api.routes.interventions.InterventionService", FakeService)
    app.dependency_overrides[get_db] = lambda: (yield object())
    try:
        response = TestClient(app).post(
            "/follow-up-cases/4/interventions",
            json={"type": "Visita", "description": "Visita realizada."},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 201
    assert response.json()["responsible_user_id"] == 1


def test_list_endpoint_returns_interventions_for_case(monkeypatch):
    intervention = SimpleNamespace(
        id=8,
        follow_up_case_id=4,
        responsible_user_id=1,
        type="Contato",
        description="Contato realizado.",
        performed_at=datetime(2026, 1, 10, 10, 0),
    )

    class FakeService:
        def list_for_case(self, db, case_id):
            assert case_id == 4
            return [(intervention, "Coordenador")]

    monkeypatch.setattr("app.api.routes.interventions.InterventionService", FakeService)
    app.dependency_overrides[get_db] = lambda: (yield object())
    try:
        response = TestClient(app).get("/follow-up-cases/4/interventions")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json()[0]["type"] == "Contato"

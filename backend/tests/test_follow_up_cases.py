"""Testes da fila de acompanhamento."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.database.connection import get_db
from app.models.follow_up_case import FollowUpPriority, FollowUpStatus
from app.services.follow_up_case_service import (
    ActiveFollowUpCaseExistsError,
    FollowUpCaseCompletedError,
    FollowUpCaseService,
    FollowUpStudentNotFoundError,
    InvalidFollowUpTransitionError,
)
from app.core.dependencies import get_current_user
from app.models.user import User

pytestmark = pytest.mark.usefixtures("authenticated_user")


class FakeDb:
    def __init__(self, student):
        self.student = student
        self.commits = 0

    def get(self, model, identifier, with_for_update=False):
        return self.student if self.student and identifier == self.student.id else None

    def commit(self):
        self.commits += 1

    def refresh(self, value):
        return None

    def rollback(self):
        return None


class FakeStudentRepository:
    def get_by_id(self, db, student_id):
        return db.student if db.student and db.student.id == student_id else None


class FakeUserRepository:
    def __init__(self, user=None):
        self.user = user

    def get_by_id(self, db, user_id):
        return self.user if self.user and self.user.id == user_id else None


class FakeCaseRepository:
    def __init__(self, case=None):
        self.case = case
        self.active = None
        self.next_id = 10

    def get_active_for_student(self, db, student_id):
        return self.active

    def add(self, db, case):
        case.id = self.next_id
        self.next_id += 1
        self.case = case
        if case.status != FollowUpStatus.COMPLETED:
            self.active = case
        return case

    def get_by_id(self, db, case_id):
        if self.case is None or self.case.id != case_id:
            return None
        return (self.case, "Ana", "MAT-001", 2, "5º A", "Coordenação")


def service(case=None, user=None):
    repository = FakeCaseRepository(case)
    instance = FollowUpCaseService(
        repository=repository,
        student_repository=FakeStudentRepository(),
        user_repository=FakeUserRepository(user),
    )
    return instance, repository


def test_create_case_sets_pending_and_opened_at():
    db = FakeDb(SimpleNamespace(id=1))
    instance, repository = service(user=SimpleNamespace(id=2, is_active=True))

    created = instance.create(
        db, student_id=1, title="Baixa frequência", description=None,
        priority=FollowUpPriority.ALTA, responsible_user_id=2,
    )

    assert created.status == FollowUpStatus.PENDING
    assert created.completed_at is None
    assert isinstance(created.opened_at, datetime)
    assert repository.case is created


def test_create_case_rejects_second_active_case():
    db = FakeDb(SimpleNamespace(id=1))
    instance, repository = service(user=None)
    repository.active = SimpleNamespace(id=3, status=FollowUpStatus.PENDING)

    with pytest.raises(ActiveFollowUpCaseExistsError):
        instance.create(
            db, student_id=1, title="Outro caso", description=None,
            priority=FollowUpPriority.MEDIA, responsible_user_id=None,
        )


def test_create_case_rejects_missing_student():
    db = FakeDb(None)
    instance, _ = service()

    with pytest.raises(FollowUpStudentNotFoundError):
        instance.create(
            db, student_id=1, title="Caso", description=None,
            priority=FollowUpPriority.MEDIA, responsible_user_id=None,
        )


def test_status_flow_completes_and_reopens_case():
    case = SimpleNamespace(
        id=1, student_id=1, status=FollowUpStatus.PENDING,
        completed_at=None, responsible_user_id=None,
    )
    db = FakeDb(SimpleNamespace(id=1))
    instance, _ = service(case)

    instance.change_status(db, 1, FollowUpStatus.IN_PROGRESS, False)
    instance.change_status(db, 1, FollowUpStatus.COMPLETED, False)
    assert case.completed_at is not None
    instance.change_status(db, 1, FollowUpStatus.PENDING, True)
    assert case.completed_at is None


def test_completed_case_cannot_be_edited_without_reopen():
    case = SimpleNamespace(
        id=1, student_id=1, status=FollowUpStatus.COMPLETED,
        completed_at=datetime.now(), responsible_user_id=None,
    )
    db = FakeDb(SimpleNamespace(id=1))
    instance, _ = service(case)

    with pytest.raises(FollowUpCaseCompletedError):
        instance.update(db, 1, {"title": "Alteração"})


def test_invalid_status_transition_is_rejected():
    case = SimpleNamespace(
        id=1, student_id=1, status=FollowUpStatus.PENDING,
        completed_at=None, responsible_user_id=None,
    )
    db = FakeDb(SimpleNamespace(id=1))
    instance, _ = service(case)

    with pytest.raises(InvalidFollowUpTransitionError):
        instance.change_status(db, 1, FollowUpStatus.COMPLETED, False)


def test_list_endpoint_returns_paginated_envelope(monkeypatch):
    case = SimpleNamespace(
        id=1, student_id=1, title="Acompanhamento", description=None,
        status=FollowUpStatus.PENDING, priority=FollowUpPriority.MEDIA,
        responsible_user_id=None, opened_at=datetime(2026, 1, 1), completed_at=None,
    )
    row = (case, "Ana", "MAT-001", 2, "5º A", None)

    class FakeListService:
        def list(self, db, **filters):
            assert filters["status"] == FollowUpStatus.PENDING
            return [row], 1

    monkeypatch.setattr("app.api.routes.follow_up_cases.FollowUpCaseService", FakeListService)
    app.dependency_overrides[get_db] = lambda: (yield object())
    try:
        response = TestClient(app).get("/follow-up-cases?status=pending&page=1&page_size=20")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["student_name"] == "Ana"

def test_list_endpoint_rejects_non_coordinator():
    user = User(
        id=2,
        name="Professor",
        email="professor@edualerta.com",
        password_hash="hash-de-teste",
        role="professor",
        is_active=True,
    )

    app.dependency_overrides[get_current_user] = lambda: user

    try:
        response = TestClient(app).get("/follow-up-cases")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403


def test_list_endpoint_allows_coordenadora(monkeypatch):
    user = User(
        id=3,
        name="Coordenadora",
        email="coordenadora@edualerta.com",
        password_hash="hash-de-teste",
        role="coordenadora",
        is_active=True,
    )

    app.dependency_overrides[get_current_user] = lambda: user

    try:
        response = TestClient(app).get("/follow-up-cases")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 200

def test_list_endpoint_rejects_unauthenticated_user():
    previous_override = app.dependency_overrides.pop(get_current_user, None)

    try:
        response = TestClient(app).get("/follow-up-cases")
    finally:
        if previous_override is not None:
            app.dependency_overrides[get_current_user] = previous_override

    assert response.status_code == 401
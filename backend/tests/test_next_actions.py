"""Testes de próximas ações."""

from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.models.follow_up_case import FollowUpStatus
from app.models.next_action import NextActionStatus
from app.models.user import User
from app.services.next_action_service import (
    NextActionCaseCompletedError,
    NextActionCaseNotFoundError,
    NextActionDueDateError,
    NextActionService,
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


class FakeNextActionRepository:
    def __init__(self):
        self.items = []

    def add(self, db, action):
        action.id = 8
        self.items.append(action)

    def list_for_case(self, db, case_id):
        return [(item, "Coordenador") for item in self.items if item.follow_up_case_id == case_id]

    def get_by_id(self, db, action_id):
        for item in self.items:
            if item.id == action_id:
                return item, "Coordenador"
        return None


def coordinator() -> User:
    return User(
        id=1,
        name="Coordenador",
        email="coordenador@edualerta.com",
        password_hash="hash",
        role="coordenador",
        is_active=True,
    )


def make_service(case_status=FollowUpStatus.PENDING):
    repository = FakeNextActionRepository()
    return (
        NextActionService(
            repository=repository,
            case_repository=FakeCaseRepository(case_status),
        ),
        repository,
    )


def test_create_next_action_sets_authenticated_responsible_and_pending_status():
    service, repository = make_service()
    action = service.create(
        FakeDb(),
        follow_up_case_id=4,
        responsible_user=coordinator(),
        description="Realizar novo contato.",
        due_date=date.today(),
    )

    assert action.id == 8
    assert action.responsible_user_id == 1
    assert action.status == NextActionStatus.PENDING
    assert isinstance(action.created_at, datetime)
    assert repository.items == [action]


def test_create_rejects_missing_case():
    service, _ = make_service()

    with pytest.raises(NextActionCaseNotFoundError):
        service.create(
            FakeDb(),
            follow_up_case_id=99,
            responsible_user=coordinator(),
            description="Ação",
            due_date=date.today(),
        )


def test_create_rejects_completed_case_and_past_date():
    service, _ = make_service(FollowUpStatus.COMPLETED)
    with pytest.raises(NextActionCaseCompletedError):
        service.create(
            FakeDb(),
            follow_up_case_id=4,
            responsible_user=coordinator(),
            description="Ação",
            due_date=date.today(),
        )

    service, _ = make_service()
    with pytest.raises(NextActionDueDateError):
        service.create(
            FakeDb(),
            follow_up_case_id=4,
            responsible_user=coordinator(),
            description="Ação",
            due_date=date.today() - timedelta(days=1),
        )


def test_multiple_pending_actions_are_allowed_and_listed_by_case():
    service, repository = make_service()
    db = FakeDb()
    for description in ("Primeira ação", "Segunda ação"):
        service.create(
            db,
            follow_up_case_id=4,
            responsible_user=coordinator(),
            description=description,
            due_date=date.today(),
        )

    actions = service.list_for_case(db, 4)
    assert len(actions) == 2
    assert all(item[0].status == NextActionStatus.PENDING for item in actions)
    assert len(repository.items) == 2


def test_status_can_be_completed_or_cancelled():
    service, _ = make_service()
    db = FakeDb()
    action = service.create(
        db,
        follow_up_case_id=4,
        responsible_user=coordinator(),
        description="Ação",
        due_date=date.today(),
    )

    updated = service.update_status(
        db,
        action_id=action.id,
        status=NextActionStatus.COMPLETED,
    )
    assert updated.status == NextActionStatus.COMPLETED



from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from pydantic import SecretStr

from app.core import security


@pytest.fixture
def mock_settings(monkeypatch):
    """Fornece configurações JWT controladas para os testes."""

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

    return settings


# =========================
# TESTES DE SENHA
# =========================

def test_hash_password_generates_hash():
    password = "SenhaSegura123!"

    password_hash = security.hash_password(password)

    assert password_hash != password
    assert password_hash.startswith("$argon2id$")


def test_hash_password_generates_different_hashes():
    password = "SenhaSegura123!"

    first_hash = security.hash_password(password)
    second_hash = security.hash_password(password)

    assert first_hash != second_hash


def test_verify_password_with_correct_password():
    password = "SenhaSegura123!"
    password_hash = security.hash_password(password)

    result = security.verify_password(password, password_hash)

    assert result is True


def test_verify_password_with_incorrect_password():
    password_hash = security.hash_password("SenhaSegura123!")

    result = security.verify_password(
        "SenhaErrada123!",
        password_hash,
    )

    assert result is False


def test_verify_password_with_invalid_hash():
    result = security.verify_password(
        "SenhaSegura123!",
        "hash-invalido",
    )

    assert result is False


# =========================
# TESTES DE JWT
# =========================

def test_create_access_token(mock_settings):
    token = security.create_access_token(user_id=1)

    assert isinstance(token, str)
    assert len(token) > 0


def test_decode_valid_access_token(mock_settings):
    token = security.create_access_token(user_id=1)

    payload = security.decode_access_token(token)

    assert payload["sub"] == "1"
    assert "iat" in payload
    assert "exp" in payload


def test_decode_expired_access_token(mock_settings):
    expired_payload = {
        "sub": "1",
        "iat": datetime.now(timezone.utc) - timedelta(minutes=10),
        "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
    }

    token = jwt.encode(
        expired_payload,
        mock_settings.jwt_secret_key.get_secret_value(),
        algorithm=mock_settings.jwt_algorithm,
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        security.decode_access_token(token)


def test_decode_token_with_invalid_signature(mock_settings):
    token = jwt.encode(
        {"sub": "1"},
        "outra-chave-secreta",
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        security.decode_access_token(token)


def test_decode_malformed_token(mock_settings):
    token = "token-invalido"

    with pytest.raises(jwt.InvalidTokenError):
        security.decode_access_token(token)

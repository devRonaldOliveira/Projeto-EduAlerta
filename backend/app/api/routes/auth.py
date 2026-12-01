
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import CurrentUser
from app.database.connection import get_db
from app.schemas.auth_schema import (
    AuthUserResponse,
    LoginRequest,
    TokenResponse,
)
from app.services.auth_service import (
    AuthService,
    InvalidCredentialsError,
)


router = APIRouter(prefix="/auth", tags=["auth"])

DbSession = Annotated[Session, Depends(get_db)]


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Autentica o coordenador",
)
def login(
    payload: LoginRequest,
    response: Response,
    db: DbSession,
) -> TokenResponse:
    """Valida as credenciais e armazena o JWT em cookie HttpOnly."""

    try:
        user, access_token = AuthService().authenticate(
            db,
            email=payload.email.strip().lower(),
            password=payload.password,
        )
    except InvalidCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    settings = get_settings()
    expires_in = settings.access_token_expire_minutes * 60

    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.app_env == "production",
        samesite="lax",
        max_age=expires_in,
        path="/",
    )

    return TokenResponse(
        expires_in=expires_in,
        user=AuthUserResponse.model_validate(user),
    )


@router.get(
    "/me",
    response_model=AuthUserResponse,
    summary="Retorna o usuário autenticado",
)
def get_me(current_user: CurrentUser) -> AuthUserResponse:
    """Retorna os dados públicos do coordenador autenticado."""

    return current_user


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Encerra a sessão do coordenador",
)
def logout(response: Response) -> Response:
    """Remove o cookie de autenticação do navegador."""
    settings = get_settings()

    response.delete_cookie(
        key="access_token",
        path="/",
        httponly=True,
        secure=settings.app_env == "production",
        samesite="lax",
    )

    response.status_code = status.HTTP_204_NO_CONTENT
    return response

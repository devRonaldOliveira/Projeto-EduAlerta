
from pydantic import BaseModel, ConfigDict, Field


class LoginRequest(BaseModel):
    """Dados necessários para autenticar o coordenador."""

    email: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=128)


class AuthUserResponse(BaseModel):
    """Dados públicos do usuário autenticado."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: str



class TokenResponse(BaseModel):
    """Resposta de autenticação com dados públicos do usuário."""

    expires_in: int
    user: AuthUserResponse


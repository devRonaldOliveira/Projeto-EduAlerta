import logging
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import URL, create_engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

logger = logging.getLogger(__name__)
BACKEND_ROOT = Path(__file__).resolve().parents[2]


def build_database_url(settings=None) -> URL:
    """Monta a URL sem interpolar manualmente a senha na string."""

    settings = settings or get_settings()
    return URL.create(
        drivername="mysql+pymysql",
        username=settings.database_user,
        password=settings.database_password.get_secret_value(),
        host=settings.database_host,
        port=settings.database_port,
        database=settings.database_name,
    )


def build_engine_options(settings=None) -> dict[str, object]:
    """Retorna opções adicionais sem alterar a conexão local padrão."""

    settings = settings or get_settings()
    options: dict[str, object] = {"pool_pre_ping": True}

    ca_path = resolve_ssl_ca_path(settings.database_ssl_ca)
    if ca_path:
        options["connect_args"] = {
            "ssl": {
                "ca": ca_path,
            }
        }

    return options


def resolve_ssl_ca_path(value: str | None) -> str | None:
    """Resolve o CA relativo à raiz do backend, sem alterar valores vazios."""

    if not value:
        return None

    path = Path(value).expanduser()
    return str(path if path.is_absolute() else BACKEND_ROOT / path)


_settings = get_settings()
engine = create_engine(
    build_database_url(_settings),
    **build_engine_options(_settings),
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    """Abre uma sessão por requisição e garante seu fechamento."""

    db = None
    try:
        db = SessionLocal()
        yield db
    except SQLAlchemyError as exc:
        logger.exception(
            "Database session failure (%s): %s",
            type(exc).__name__,
            exc,
        )
        raise
    finally:
        if db is not None:
            try:
                db.close()
            except SQLAlchemyError as exc:
                logger.exception(
                    "Database session close failure (%s): %s",
                    type(exc).__name__,
                    exc,
                )
                raise

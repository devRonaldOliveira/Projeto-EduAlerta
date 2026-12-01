from pathlib import Path
from types import SimpleNamespace

from app.database.connection import BACKEND_ROOT, build_engine_options


def make_settings(database_ssl_ca=None):
    return SimpleNamespace(database_ssl_ca=database_ssl_ca)


def test_engine_options_without_ca_preserve_local_connection():
    assert build_engine_options(make_settings()) == {"pool_pre_ping": True}


def test_engine_options_with_ca_configure_pymysql_ssl():
    ca_path = str(Path("C:/certs/tidb-ca.pem"))

    assert build_engine_options(make_settings(ca_path)) == {
        "pool_pre_ping": True,
        "connect_args": {
            "ssl": {
                "ca": ca_path,
            }
        },
    }


def test_engine_options_resolve_relative_ca_from_backend_root():
    options = build_engine_options(make_settings("certs/isrgrootx1.pem"))

    assert options["connect_args"]["ssl"]["ca"] == str(
        BACKEND_ROOT / Path("certs/isrgrootx1.pem")
    )

from types import SimpleNamespace

from app.database.connection import build_engine_options


def make_settings(database_ssl_ca=None):
    return SimpleNamespace(database_ssl_ca=database_ssl_ca)


def test_engine_options_without_ca_preserve_local_connection():
    assert build_engine_options(make_settings()) == {"pool_pre_ping": True}


def test_engine_options_with_ca_configure_pymysql_ssl():
    assert build_engine_options(make_settings("C:/certs/tidb-ca.pem")) == {
        "pool_pre_ping": True,
        "connect_args": {
            "ssl": {
                "ca": "C:/certs/tidb-ca.pem",
            }
        },
    }

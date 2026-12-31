# Database configuration
import os


def _get_port(default=3306):
    raw = (os.environ.get("DB_PORT") or "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


DB_HOST = (os.environ.get("DB_HOST") or "localhost").strip()
DB_CONFIG = {
    "host": DB_HOST,
    "port": _get_port(3306),
    "user": (os.environ.get("DB_USER") or "root").strip(),
    "password": os.environ.get("DB_PASSWORD") or "",
    "database": (os.environ.get("DB_NAME") or "makenear_ai").strip(),
    "connection_timeout": 10,
}

# Optional TLS/SSL settings for hosted cloud MySQL (e.g., Filess.io, TiDB Cloud, Aiven)
_ssl_ca = (os.environ.get("DB_SSL_CA") or "").strip()
_ssl_mode = (os.environ.get("DB_SSL") or "").strip().lower()
if _ssl_ca and os.path.isfile(_ssl_ca):
    DB_CONFIG["ssl_ca"] = _ssl_ca
    DB_CONFIG["ssl_verify_cert"] = True
    DB_CONFIG["ssl_verify_identity"] = True
elif _ssl_mode in ("0", "false", "no", "disabled"):
    DB_CONFIG["ssl_disabled"] = True
elif _ssl_mode in ("1", "true", "yes", "required", "verify_ca", "verify_identity"):
    if os.path.isfile("/etc/ssl/certs/ca-certificates.crt") and _ssl_mode in ("verify_ca", "verify_identity"):
        DB_CONFIG["ssl_ca"] = "/etc/ssl/certs/ca-certificates.crt"
        DB_CONFIG["ssl_verify_cert"] = True
        DB_CONFIG["ssl_verify_identity"] = (_ssl_mode == "verify_identity")
    else:
        DB_CONFIG["ssl_disabled"] = False

# Flask session security
SECRET_KEY = os.environ.get(
    "FLASK_SECRET_KEY",
    "local-development-secret-change-before-deployment"
)

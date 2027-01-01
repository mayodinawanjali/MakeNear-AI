
# Database configuration
import os

DB_CONFIG = {
    "host": os.environ.get("DB_HOST", "localhost"),
    "port": int(os.environ.get("DB_PORT", "3306")),
    "user": os.environ.get("DB_USER", "root"),
    "password": os.environ.get("DB_PASSWORD", ""),
    "database": os.environ.get("DB_NAME", "makenear_ai"),
}
if os.environ.get("DB_HOST"):
    DB_CONFIG.update(ssl_ca="/etc/ssl/certs/ca-certificates.crt",
                     ssl_verify_cert=True, ssl_verify_identity=True)
# Flask session security
SECRET_KEY = os.environ.get(
    "FLASK_SECRET_KEY",
    "local-development-secret-change-before-deployment"
)

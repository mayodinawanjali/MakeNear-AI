# Local development settings. Environment variables override these values.
import os

DB_CONFIG = {
    "host": "localhost",
    "user": "root",
    "password": "",          # XAMPP default is an empty password
    "database": "makenear_ai",
}

# Used to protect the login cookie. Change it to any long random text.
SECRET_KEY = os.environ.get("FLASK_SECRET_KEY", "local-development-secret-change-before-deployment")

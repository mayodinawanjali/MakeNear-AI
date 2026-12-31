# One small function that opens a connection to MySQL.
import mysql.connector
try:
    from .config import DB_CONFIG
except ImportError:
    from config import DB_CONFIG


def get_connection():
    return mysql.connector.connect(**DB_CONFIG)

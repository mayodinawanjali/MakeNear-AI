# Checks the connection to MySQL.   Run:  python test_db.py
from db import get_connection

try:
    conn = get_connection()
except Exception as error:
    print("FAILED to connect to MySQL.")
    print("Reason:", error)
    print("Check: 1) MySQL is green in XAMPP  2) password in config.py  3) database name is makenear_ai")
    raise SystemExit(1)

cur = conn.cursor()
cur.execute("SHOW TABLES")
tables = [row[0] for row in cur.fetchall()]
print("Connected to MySQL. Tables found:", len(tables))
for name in tables:
    print(" -", name)
if len(tables) != 11:
    print("WARNING: expected 11 tables. Run database/schema.sql again in phpMyAdmin.")

cur.execute("SELECT name FROM categories")
print("Categories:", [row[0] for row in cur.fetchall()])
cur.execute("SELECT email, role FROM users")
print("Users:", cur.fetchall())
cur.close()
conn.close()

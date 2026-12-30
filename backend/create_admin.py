# Run once to create the admin account:  python create_admin.py
# NOTE: when you type the password, NOTHING appears on the screen. This is normal (it hides the password).
from getpass import getpass
from werkzeug.security import generate_password_hash
from db import get_connection

email = input("Admin email: ").strip().lower()
print("Now type the password. Nothing will show while you type - that is normal. Press Enter when done.")
password = getpass("Admin password (min 8 characters): ")
again = getpass("Type the password again: ")

if "@" not in email:
    raise SystemExit("That is not a valid email.")
if len(password) < 8:
    raise SystemExit("Password is too short (minimum 8 characters).")
if password != again:
    raise SystemExit("The two passwords do not match.")

conn = get_connection()
cur = conn.cursor()
cur.execute("SELECT user_id FROM users WHERE email = %s", (email,))
if cur.fetchone():
    raise SystemExit("That email already exists. Use another email, or delete the row in phpMyAdmin (users table).")
cur.execute("INSERT INTO users (full_name, email, password_hash, role) VALUES (%s, %s, %s, 'admin')",
            ("Administrator", email, generate_password_hash(password)))
conn.commit()
cur.close()
conn.close()
print("Admin account created. You can log in with the Admin button.")

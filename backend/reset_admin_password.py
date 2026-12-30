"""Safely reset an existing MakeNear AI admin account password.

Run from the backend folder:
    python reset_admin_password.py
"""
from getpass import getpass
from werkzeug.security import generate_password_hash
from db import get_connection

email = input("Admin email: ").strip().lower()
if not email or "@" not in email:
    raise SystemExit("Please enter a valid admin email address.")

print("Enter your new password. Nothing will appear while you type.")
password = getpass("New password (minimum 8 characters): ")
confirm_password = getpass("Confirm new password: ")

if len(password) < 8:
    raise SystemExit("Password must contain at least 8 characters.")
if password != confirm_password:
    raise SystemExit("The passwords do not match. No changes were made.")

conn = None
cur = None
try:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute(
        "SELECT user_id, role FROM users WHERE email = %s LIMIT 1",
        (email,),
    )
    account = cur.fetchone()

    if not account:
        raise SystemExit("No account was found with that email. No changes were made.")
    if account[1] != "admin":
        raise SystemExit("That email belongs to a non-admin account. No changes were made.")

    password_hash = generate_password_hash(password)
    cur.execute(
        "UPDATE users SET password_hash = %s WHERE user_id = %s AND role = 'admin'",
        (password_hash, account[0]),
    )
    conn.commit()
    print("Admin password updated successfully. You can now log in with the new password.")
except SystemExit:
    raise
except Exception as error:
    if conn:
        conn.rollback()
    print("Could not reset the admin password:", error)
    raise SystemExit(1)
finally:
    if cur:
        cur.close()
    if conn:
        conn.close()

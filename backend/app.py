# MakeNear AI - Flask backend
import time
import json
import os
import re
import sys
import uuid
from pathlib import Path
import requests as http_requests
from datetime import date, timedelta
from functools import wraps

from flask import Flask, jsonify, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename
from dotenv import load_dotenv
from PIL import Image

# Lets Python find config.py and db.py on Vercel
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import config
from db import get_connection

# Load the API key from the project-root .env file.
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))

# The project folder (one level above "backend")
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
AVATAR_DIR = (
    "/tmp/avatars" if os.environ.get("VERCEL")
    else os.path.join(BASE_DIR, "uploads", "avatars")
)
os.makedirs(AVATAR_DIR, exist_ok=True)
app_max_upload_bytes = 2 * 1024 * 1024

app = Flask(__name__)
app.secret_key = config.SECRET_KEY

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PHONE_RE = re.compile(r"^\+?[0-9\s-]{9,15}$")

DASHBOARDS = {
    "customer": "/pages/customer-dashboard.html",
    "business": "/pages/business-dashboard.html",
    "admin": "/pages/admin-dashboard.html",
}


# ---------- Serve the frontend (only these three places, so backend files stay private) ----------
@app.route("/")
@app.route("/index.html")
def home():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/pages/<path:filename>")
def pages(filename):
    return send_from_directory(os.path.join(BASE_DIR, "pages"), filename)


@app.route("/assets/<path:filename>")
def assets(filename):
    return send_from_directory(os.path.join(BASE_DIR, "assets"), filename)


# ---------- Helpers ----------
def fail(message, status=400):
    return jsonify({"success": False, "message": message}), status


def check_common(data, required):
    """Returns an error message, or None if the data is fine."""
    for field in required:
        if not str(data.get(field, "")).strip():
            return "Please fill in all required fields."
    if not EMAIL_RE.match(data["email"].strip()):
        return "Enter a valid email address."
    if not PHONE_RE.match(data["phone"].strip()):
        return "Enter a valid phone number."
    if len(data["password"]) < 8:
        return "Password must be at least 8 characters."
    if data["password"] != data["confirm_password"]:
        return "Passwords do not match."
    return None


def login_required(*roles):
    """Use on later routes: @login_required('customer')"""
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            if "user_id" not in session:
                return fail("Please log in first.", 401)
            if roles and session.get("role") not in roles:
                return fail("You do not have permission for this page.", 403)
            return func(*args, **kwargs)
        return wrapper
    return decorator


# ---------- Public homepage businesses ----------
@app.route("/api/public/businesses", methods=["GET"])
def public_businesses():
    """Return active registered businesses for the public homepage."""
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute(
            "SELECT b.business_id, b.business_name, b.city, b.district, c.name AS category, u.profile_image "
            "FROM businesses b "
            "JOIN users u ON u.user_id = b.user_id "
            "JOIN categories c ON c.category_id = b.category_id "
            "WHERE b.status = 'active' AND u.status = 'active' AND c.status = 'active' "
            "ORDER BY b.business_id DESC LIMIT 9"
        )
        businesses = cur.fetchall()
        for business in businesses:
            cur.execute(
                "SELECT skill_name FROM business_skills WHERE business_id = %s ORDER BY skill_id LIMIT 5",
                (business["business_id"],),
            )
            business["skills"] = [row["skill_name"] for row in cur.fetchall()]
        return jsonify({"success": True, "businesses": businesses})
    except Exception as error:
        print("Public businesses error:", error)
        return fail("Could not load registered businesses.", 500)
    finally:
        cur.close()
        conn.close()


# ---------- Account settings ----------
@app.route("/api/customer/profile", methods=["GET", "PUT"])
@login_required("customer")
def customer_profile():
    d = request.get_json(silent=True) or {}
    v = {k: str(d.get(k, "")).strip() for k in ("fullName", "email", "phone", "address")}
    v["email"] = v["email"].lower()
    if request.method == "PUT":
        if not all(v.values()):
            return fail("Please fill in all required fields.")
        if not EMAIL_RE.match(v["email"]):
            return fail("Enter a valid email address.")
        if not PHONE_RE.match(v["phone"]):
            return fail("Enter a valid phone number.")
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        uid = session["user_id"]
        if request.method == "GET":
            cur.execute("SELECT u.full_name AS fullName, u.email, u.phone, c.address FROM users u "
                        "JOIN customers c ON c.user_id = u.user_id WHERE u.user_id = %s", (uid,))
            return jsonify({"success": True, "profile": cur.fetchone() or {}})
        cur.execute("SELECT user_id FROM users WHERE email = %s AND user_id <> %s", (v["email"], uid))
        if cur.fetchone():
            return fail("That email is already used by another account.")
        cur.execute("UPDATE users SET full_name = %s, email = %s, phone = %s WHERE user_id = %s",
                    (v["fullName"], v["email"], v["phone"], uid))
        cur.execute("UPDATE customers SET address = %s WHERE user_id = %s", (v["address"], uid))
        conn.commit()
        session["name"] = v["fullName"]
        return jsonify({"success": True, "message": "Profile saved."})
    except Exception as error:
        conn.rollback()
        print("Customer profile error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/account/password", methods=["POST"])
@login_required("customer", "business", "admin")
def change_password():
    d = request.get_json(silent=True) or {}
    current, new = str(d.get("current", "")), str(d.get("new", ""))
    if len(new) < 8:
        return fail("New password must be at least 8 characters.")
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT password_hash FROM users WHERE user_id = %s", (session["user_id"],))
        row = cur.fetchone()
        if not row or not check_password_hash(row[0], current):
            return fail("Current password is incorrect.")
        cur.execute("UPDATE users SET password_hash = %s WHERE user_id = %s",
                    (generate_password_hash(new), session["user_id"]))
        conn.commit()
        return jsonify({"success": True, "message": "Password changed."})
    except Exception as error:
        conn.rollback()
        print("Change password error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


# ---------- Registration ----------
@app.route("/api/register/customer", methods=["POST"])
def register_customer():
    data = request.get_json(silent=True) or {}
    required = ["full_name", "email", "phone", "address", "password", "confirm_password"]
    problem = check_common(data, required)
    if problem:
        return fail(problem)

    email = data["email"].strip().lower()
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT user_id FROM users WHERE email = %s", (email,))
        if cur.fetchone():
            return fail("This email is already registered.", 409)

        cur.execute(
            "INSERT INTO users (full_name, email, phone, password_hash, role) "
            "VALUES (%s, %s, %s, %s, 'customer')",
            (data["full_name"].strip(), email, data["phone"].strip(),
             generate_password_hash(data["password"])),
        )
        user_id = cur.lastrowid
        cur.execute("INSERT INTO customers (user_id, address) VALUES (%s, %s)",
                    (user_id, data["address"].strip()))
        conn.commit()                     # both inserts saved together
        return jsonify({"success": True, "message": "Account created. Please log in."}), 201
    except Exception as error:
        conn.rollback()                   # undo if anything failed
        print("Register customer error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/register/business", methods=["POST"])
def register_business():
    data = request.get_json(silent=True) or {}
    required = ["owner_name", "business_name", "email", "phone", "category",
                "district", "city", "password", "confirm_password"]
    problem = check_common(data, required)
    if problem:
        return fail(problem)

    email = data["email"].strip().lower()
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT category_id FROM categories WHERE name = %s AND status = 'active'",
                    (data["category"].strip(),))
        category = cur.fetchone()
        if not category:
            return fail("Choose Tailoring or Woodworking as the category.")

        cur.execute("SELECT user_id FROM users WHERE email = %s", (email,))
        if cur.fetchone():
            return fail("This email is already registered.", 409)

        cur.execute(
            "INSERT INTO users (full_name, email, phone, password_hash, role) "
            "VALUES (%s, %s, %s, %s, 'business')",
            (data["owner_name"].strip(), email, data["phone"].strip(),
             generate_password_hash(data["password"])),
        )
        user_id = cur.lastrowid
        cur.execute(
            "INSERT INTO businesses (user_id, category_id, business_name, district, city, phone) "
            "VALUES (%s, %s, %s, %s, %s, %s)",
            (user_id, category[0], data["business_name"].strip(), data["district"].strip(),
             data["city"].strip(), data["phone"].strip()),
        )
        conn.commit()
        return jsonify({"success": True, "message": "Business registered. Please log in."}), 201
    except Exception as error:
        conn.rollback()
        print("Register business error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


# ---------- Login, logout, who am I ----------
def do_login(allowed_roles, forced_role=None):
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = forced_role or str(data.get("role", ""))
    if not email or not password or role not in allowed_roles:
        return fail("Enter your email, password and account type.")

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT user_id, full_name, password_hash, role, status "
                    "FROM users WHERE email = %s", (email,))
        user = cur.fetchone()
        # One message for every wrong case, so nobody can guess which emails exist.
        if (not user or user["role"] != role
                or not check_password_hash(user["password_hash"], password)):
            return fail("Invalid email, password or account type.", 401)
        if user["status"] != "active":
            return fail("This account is deactivated. Contact the admin.", 403)

        session.clear()
        session["user_id"] = user["user_id"]
        session["role"] = user["role"]
        session["name"] = user["full_name"]
        return jsonify({"success": True, "role": user["role"], "name": user["full_name"],
                        "redirect": DASHBOARDS[user["role"]]})
    except Exception as error:
        print("Login error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/login", methods=["POST"])
def login():
    # Public login page: customers and businesses only. Admins cannot log in here.
    return do_login(("customer", "business"))


@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    # Separate admin login page (pages/admin-login.html): admins only.
    return do_login(("admin",), forced_role="admin")


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/me")
def me():
    if "user_id" not in session:
        return fail("Not logged in.", 401)
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT profile_image FROM users WHERE user_id = %s", (session["user_id"],))
        row = cur.fetchone()
        image_url = row[0] if row else None
    finally:
        cur.close()
        conn.close()
    return jsonify({"success": True, "user_id": session["user_id"],
                    "role": session["role"], "name": session["name"],
                    "image": image_url})

@app.route("/api/profile/image", methods=["POST"])
@login_required("customer", "business")
def upload_profile_image():
    uploaded = request.files.get("image")
    if not uploaded or not uploaded.filename:
        return fail("Choose an image file.")
    uploaded.stream.seek(0, os.SEEK_END)
    size = uploaded.stream.tell()
    uploaded.stream.seek(0)
    if size > app_max_upload_bytes:
        return fail("Image must be 2 MB or smaller.")
    try:
        image = Image.open(uploaded.stream)
        image.verify()
        image_format = image.format
    except Exception:
        return fail("The uploaded file is not a valid image.")
    extensions = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
    if image_format not in extensions:
        return fail("Only JPG, PNG and WEBP images are allowed.")
    extension = extensions[image_format]
    filename = f"user_{int(session['user_id'])}_{uuid.uuid4().hex}{extension}"
    destination = os.path.join(AVATAR_DIR, secure_filename(filename))
    uploaded.stream.seek(0)
    try:
        with Image.open(uploaded.stream) as img:
            img.convert("RGB").save(destination, format="JPEG" if extension == ".jpg" else image_format)
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("SELECT profile_image FROM users WHERE user_id = %s", (session["user_id"],))
        previous = cur.fetchone()
        cur.execute("UPDATE users SET profile_image = %s WHERE user_id = %s",
                    ("/uploads/avatars/" + filename, session["user_id"]))
        conn.commit()
        cur.close()
        conn.close()
        if previous and previous[0]:
            old_name = os.path.basename(previous[0])
            old_path = os.path.join(AVATAR_DIR, old_name)
            if os.path.isfile(old_path):
                os.remove(old_path)
        return jsonify({"success": True, "url": "/uploads/avatars/" + filename})
    except Exception as error:
        print("Profile image upload error:", error)
        if os.path.isfile(destination):
            os.remove(destination)
        return fail("Could not save the profile image. Please try again.", 500)


@app.route("/api/profile/image", methods=["DELETE"])
@login_required("customer", "business")
def delete_profile_image():
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT profile_image FROM users WHERE user_id = %s", (session["user_id"],))
        row = cur.fetchone()
        cur.execute("UPDATE users SET profile_image = NULL WHERE user_id = %s", (session["user_id"],))
        conn.commit()
        if row and row[0]:
            old_path = os.path.join(AVATAR_DIR, os.path.basename(row[0]))
            if os.path.isfile(old_path):
                os.remove(old_path)
        return jsonify({"success": True})
    except Exception as error:
        conn.rollback()
        print("Profile image delete error:", error)
        return fail("Could not remove the profile image.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/uploads/avatars/<path:filename>")
def uploaded_avatar(filename):
    return send_from_directory(AVATAR_DIR, filename)



# ---------- Customer requests and dashboard ----------
REQUEST_LABELS = {"confirmed": "Confirmed", "sent": "Sent to Businesses",
                  "quotations_received": "Quotations Received", "order_created": "Order Created"}


def request_code(request_id):
    return "REQ-" + str(1000 + int(request_id))


def to_iso(value):
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def parse_json(value):
    if isinstance(value, (bytes, bytearray)):
        value = value.decode()
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return {}
    return value or {}


def current_customer_id(cur):
    cur.execute("SELECT customer_id FROM customers WHERE user_id = %s", (session["user_id"],))
    row = cur.fetchone()
    return row[0] if row else None




# ---------- AI requirement extraction (Gemini API; key stays on the server) ----------
@app.route("/api/ai/extract", methods=["POST"])
@login_required("customer")
def ai_extract_requirements():
    data = request.get_json(silent=True) or {}
    category = str(data.get("category", "")).strip()
    description = str(data.get("description", "")).strip()
    if category not in ("Tailoring", "Woodworking"):
        return fail("Choose Tailoring or Woodworking.")
    if len(description) < 15 or len(description) > 2000:
        return fail("Description must be between 15 and 2000 characters.")
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return fail("AI API key is not configured. The local demo extractor can be used for testing.", 503)

    if category == "Tailoring":
        keys = ["productType", "clothingStyle", "fabric", "colour", "size", "special"]
        schema_help = "productType, clothingStyle, fabric, colour, size, special"
    else:
        keys = ["productType", "material", "dimensions", "finish", "design", "special"]
        schema_help = "productType, material, dimensions, finish, design, special"

    prompt = (
        "You extract custom product requirements from a customer's description. "
        "Return ONLY one valid JSON object with exactly these keys: " + schema_help + ". "
        "Values must be short strings. Do not invent details. If a detail is absent, use an empty string. "
        "productType should identify the requested product when clearly stated; otherwise empty. "
        "Do not estimate prices or costs. Category: " + category + ". Customer description: " + description
    )
    model = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    try:
        response = None

        # Retry the same model up to 3 times if Google returns 503
        for attempt in range(3):
            response = http_requests.post(
                url,
                params={"key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "temperature": 0.1
                    }
                },
                timeout=35
            )

            if response.status_code != 503:
                break

            if attempt < 2:
                print(f"Gemini is busy. Retrying... ({attempt + 1}/3)")
                time.sleep(3 * (attempt + 1))

        if response.status_code != 200:
            print("Gemini API error:", response.status_code, response.text[:500])
            return fail(
                "The AI service is temporarily unavailable. Please try again.",
                502
            )

        body = response.json()
        raw = body["candidates"][0]["content"]["parts"][0]["text"]
        extracted = json.loads(raw)

        if not isinstance(extracted, dict):
            raise ValueError("AI response was not a JSON object.")

        cleaned = {
            key: str(extracted.get(key, "")).strip()[:255]
            for key in keys
        }

        return jsonify({
            "success": True,
            "requirements": cleaned,
            "source": "gemini"
        })

    except (KeyError, IndexError, ValueError, TypeError) as error:
        print("Gemini output validation error:", error)
        return fail(
            "AI returned an invalid response. Please try again or enter the requirements manually.",
            502
        )

    except http_requests.RequestException as error:
        print("Gemini connection error:", error)
        return fail(
            "Could not connect to the AI service. Check your internet connection.",
            502
        )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        response = http_requests.post(
            url, params={"key": api_key}, json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1}
            }, timeout=35
        )
        if response.status_code != 200:
            print("Gemini API error:", response.status_code, response.text[:500])
            return fail("The AI service could not complete the extraction. Check your API key, model and usage limits.", 502)
        body = response.json()
        raw = body["candidates"][0]["content"]["parts"][0]["text"]
        extracted = json.loads(raw)
        if not isinstance(extracted, dict):
            raise ValueError("AI response was not a JSON object.")
        cleaned = {key: str(extracted.get(key, "")).strip()[:255] for key in keys}
        return jsonify({"success": True, "requirements": cleaned, "source": "gemini"})
    except (KeyError, IndexError, ValueError, TypeError) as error:
        print("Gemini output validation error:", error)
        return fail("AI returned an invalid response. Please try again or enter the requirements manually.", 502)
    except http_requests.RequestException as error:
        print("Gemini connection error:", error)
        return fail("Could not connect to the AI service. Check your internet connection.", 502)


@app.route("/api/requests", methods=["POST"])
@login_required("customer")
def create_request():
    data = request.get_json(silent=True) or {}
    category = str(data.get("category", "")).strip()
    description = str(data.get("description", "")).strip()
    requirements = data.get("requirements")

    if len(description) < 15 or len(description) > 2000:
        return fail("Description must be between 15 and 2000 characters.")
    # Check the (AI-extracted, customer-confirmed) requirements before saving them
    if not isinstance(requirements, dict) or not requirements or len(requirements) > 12:
        return fail("Requirements are missing or invalid.")
    clean = {}
    for key, value in requirements.items():
        key = str(key).strip()[:60]
        if key:
            clean[key] = str(value).strip()[:255] or "Not specified"
    if clean.get("Product Type", "Not specified") == "Not specified":
        return fail("Product Type is required.")

    conn = get_connection()
    cur = conn.cursor()
    try:
        customer_id = current_customer_id(cur)
        if not customer_id:
            return fail("Customer profile not found.", 404)
        cur.execute("SELECT category_id FROM categories WHERE name = %s AND status = 'active'", (category,))
        found = cur.fetchone()
        if not found:
            return fail("Choose Tailoring or Woodworking as the category.")

        cur.execute("INSERT INTO requests (customer_id, category_id, description, requirements_json) "
                    "VALUES (%s, %s, %s, %s)", (customer_id, found[0], description, json.dumps(clean)))
        request_id = cur.lastrowid
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (session["user_id"], "Your request " + request_code(request_id) + " was saved."))
        conn.commit()
        return jsonify({"success": True, "request_id": request_id, "code": request_code(request_id)}), 201
    except Exception as error:
        conn.rollback()
        print("Create request error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/requests", methods=["GET"])
@login_required("customer")
def list_requests():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT customer_id FROM customers WHERE user_id = %s", (session["user_id"],))
        owner = cur.fetchone()
        if not owner:
            return jsonify({"success": True, "requests": []})
        cur.execute(
            "SELECT r.request_id, c.name AS category, r.description, r.requirements_json, r.status, "
            "r.created_at, GROUP_CONCAT(b.business_name SEPARATOR ', ') AS sent_to "
            "FROM requests r JOIN categories c ON c.category_id = r.category_id "
            "LEFT JOIN request_recipients rr ON rr.request_id = r.request_id "
            "LEFT JOIN businesses b ON b.business_id = rr.business_id "
            "WHERE r.customer_id = %s GROUP BY r.request_id, c.name ORDER BY r.request_id DESC",
            (owner["customer_id"],))
        items = []
        for row in cur.fetchall():
            items.append({
                "dbId": row["request_id"], "id": request_code(row["request_id"]),
                "category": row["category"], "description": row["description"],
                "requirements": parse_json(row["requirements_json"]),
                "status": REQUEST_LABELS.get(row["status"], row["status"]),
                "date": to_iso(row["created_at"]),
                "sentTo": row["sent_to"].split(", ") if row["sent_to"] else [],
            })
        return jsonify({"success": True, "requests": items})
    finally:
        cur.close()
        conn.close()


@app.route("/api/customer/dashboard")
@login_required("customer")
def customer_dashboard():
    conn = get_connection()
    cur = conn.cursor()
    try:
        customer_id = current_customer_id(cur)
        if not customer_id:
            return fail("Customer profile not found.", 404)
        cur.execute(
            "SELECT (SELECT COUNT(*) FROM requests WHERE customer_id = %s), "
            "(SELECT COUNT(*) FROM request_recipients rr JOIN requests r ON r.request_id = rr.request_id "
            " WHERE r.customer_id = %s), "
            "(SELECT COUNT(*) FROM quotations q JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            " JOIN requests r ON r.request_id = rr.request_id WHERE r.customer_id = %s), "
            "(SELECT COUNT(*) FROM orders o JOIN requests r ON r.request_id = o.request_id "
            " WHERE r.customer_id = %s AND o.status <> 'collected')",
            (customer_id, customer_id, customer_id, customer_id))
        row = cur.fetchone()
        cur.execute("SELECT message, created_at FROM notifications WHERE user_id = %s "
                    "ORDER BY notification_id DESC LIMIT 5", (session["user_id"],))
        notes = [{"message": m, "created_at": to_iso(c)} for m, c in cur.fetchall()]
        return jsonify({"success": True,
                        "stats": {"requests": row[0], "matched": row[1], "quotations": row[2], "orders": row[3]},
                        "notifications": notes})
    finally:
        cur.close()
        conn.close()


# ---------- Matching and sending requests (customer) ----------
def load_own_request(cur, request_id):
    """Returns the request row only if it belongs to the logged-in customer."""
    cur.execute(
        "SELECT r.request_id, r.category_id, r.description, r.requirements_json, r.status, "
        "cu.address, cat.name AS category FROM requests r "
        "JOIN customers cu ON cu.customer_id = r.customer_id "
        "JOIN categories cat ON cat.category_id = r.category_id "
        "WHERE r.request_id = %s AND cu.user_id = %s", (request_id, session["user_id"]))
    return cur.fetchone()


@app.route("/api/requests/<int:request_id>/matches")
@login_required("customer")
def request_matches(request_id):
    """Rule-based matching: same category (required), then skill match and location match."""
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        req = load_own_request(cur, request_id)
        if not req:
            return fail("Request not found.", 404)
        text = (req["description"] + " " + " ".join(str(v) for v in parse_json(req["requirements_json"]).values())).lower()
        address = (req["address"] or "").lower()

        cur.execute("SELECT b.business_id, b.business_name, b.district, b.city, u.profile_image "
            "FROM businesses b JOIN users u ON u.user_id = b.user_id "
            "WHERE b.category_id = %s AND b.status = 'active'", (req["category_id"],))
        matches = []
        for b in cur.fetchall():
            cur.execute("SELECT skill_name FROM business_skills WHERE business_id = %s", (b["business_id"],))
            skills = [row["skill_name"] for row in cur.fetchall()]
            skill_match = any(skill.lower() in text for skill in skills)
            location_match = any(place and place.lower() in address for place in (b["city"], b["district"]))
            matches.append({"id": b["business_id"], "name": b["business_name"], "category": req["category"],
                            "city": b["city"], "district": b["district"], "skills": skills,
                            "skillMatch": skill_match, "locationMatch": location_match,
                            "profile_image": b["profile_image"]})
        # best matches first: skill match counts 2, location match counts 1
        matches.sort(key=lambda m: (-(2 * m["skillMatch"] + m["locationMatch"]), m["name"]))
        return jsonify({"success": True, "matches": matches})
    finally:
        cur.close()
        conn.close()


@app.route("/api/requests/<int:request_id>/send", methods=["POST"])
@login_required("customer")
def send_request(request_id):
    data = request.get_json(silent=True) or {}
    ids = data.get("business_ids")
    if (not isinstance(ids, list) or not ids or len(ids) > 20
            or not all(isinstance(i, int) for i in ids)):
        return fail("Select at least one business.")
    ids = sorted(set(ids))

    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        req = load_own_request(cur, request_id)
        if not req:
            return fail("Request not found.", 404)
        if req["status"] == "order_created":
            return fail("This request already has an order.")
        marks = ",".join(["%s"] * len(ids))
        cur.execute("SELECT business_id, user_id FROM businesses WHERE business_id IN (" + marks + ") "
                    "AND category_id = %s AND status = 'active'", tuple(ids) + (req["category_id"],))
        found = cur.fetchall()
        if len(found) != len(ids):
            return fail("One or more selected businesses are not available for this request.")

        code = request_code(request_id)
        sent = 0
        for b in found:
            cur.execute("INSERT IGNORE INTO request_recipients (request_id, business_id) VALUES (%s, %s)",
                        (request_id, b["business_id"]))
            if cur.rowcount == 1:                       # skip businesses that already have it
                sent += 1
                cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                            (b["user_id"], "New request " + code + " received."))
        if sent == 0:
            conn.rollback()
            return fail("This request was already sent to the selected business(es).", 409)
        cur.execute("UPDATE requests SET status = 'sent' WHERE request_id = %s AND status = 'confirmed'", (request_id,))
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (session["user_id"], "Your request " + code + " was sent to " + str(sent) + " business(es)."))
        conn.commit()
        return jsonify({"success": True, "sent": sent, "message": "Request sent to " + str(sent) + " business(es)."})
    except Exception as error:
        conn.rollback()
        print("Send request error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


# ---------- Business owner: profile, incoming requests, dashboard ----------
RECIPIENT_LABELS = {"new": "New", "accepted": "Accepted", "rejected": "Rejected", "quoted": "Quoted"}


def current_business_id(cur):
    cur.execute("SELECT business_id FROM businesses WHERE user_id = %s", (session["user_id"],))
    row = cur.fetchone()
    if not row:
        return None
    return row["business_id"] if isinstance(row, dict) else row[0]


@app.route("/api/business/profile", methods=["GET"])
@login_required("business")
def business_profile():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT b.business_id, u.full_name, u.email, b.business_name, b.phone, c.name AS category, "
                    "b.district, b.city, b.description FROM businesses b "
                    "JOIN users u ON u.user_id = b.user_id JOIN categories c ON c.category_id = b.category_id "
                    "WHERE b.user_id = %s", (session["user_id"],))
        b = cur.fetchone()
        if not b:
            return fail("Business profile not found.", 404)
        cur.execute("SELECT skill_name FROM business_skills WHERE business_id = %s ORDER BY skill_id", (b["business_id"],))
        skills = ", ".join(row["skill_name"] for row in cur.fetchall())
        return jsonify({"success": True, "profile": {
            "ownerName": b["full_name"], "businessName": b["business_name"], "email": b["email"],
            "phone": b["phone"] or "", "category": b["category"], "district": b["district"],
            "city": b["city"], "skills": skills, "description": b["description"] or ""}})
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/profile", methods=["PUT"])
@login_required("business")
def update_business_profile():
    d = request.get_json(silent=True) or {}
    v = {k: str(d.get(k, "")).strip() for k in
         ("ownerName", "businessName", "phone", "district", "city", "skills", "description")}
    if not all(v[k] for k in ("ownerName", "businessName", "phone", "district", "city")):
        return fail("Please fill in all required fields.")
    if not PHONE_RE.match(v["phone"]):
        return fail("Enter a valid phone number.")
    skills, seen = [], set()
    for item in v["skills"].split(","):
        item = item.strip()[:60]
        if item and item.lower() not in seen:
            seen.add(item.lower())
            skills.append(item)
    if len(skills) > 15:
        return fail("Please list at most 15 skills.")

    conn = get_connection()
    cur = conn.cursor()
    try:
        business_id = current_business_id(cur)
        if not business_id:
            return fail("Business profile not found.", 404)
        cur.execute("UPDATE users SET full_name = %s, phone = %s WHERE user_id = %s",
                    (v["ownerName"], v["phone"], session["user_id"]))
        cur.execute("UPDATE businesses SET business_name = %s, phone = %s, district = %s, city = %s, "
                    "description = %s WHERE business_id = %s",
                    (v["businessName"], v["phone"], v["district"], v["city"], v["description"], business_id))
        cur.execute("DELETE FROM business_skills WHERE business_id = %s", (business_id,))
        for skill in skills:
            cur.execute("INSERT INTO business_skills (business_id, skill_name) VALUES (%s, %s)", (business_id, skill))
        conn.commit()
        session["name"] = v["ownerName"]
        return jsonify({"success": True, "message": "Profile saved."})
    except Exception as error:
        conn.rollback()
        print("Update profile error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


def business_request_rows(cur, business_id, limit=None):
    sql = ("SELECT rr.recipient_id, rr.request_id, rr.status, rr.sent_at, c.name AS category, "
                      "r.description, r.requirements_json, u.profile_image FROM request_recipients rr "
           "JOIN requests r ON r.request_id = rr.request_id JOIN categories c ON c.category_id = r.category_id "
           "JOIN customers cu ON cu.customer_id = r.customer_id JOIN users u ON u.user_id = cu.user_id "
           "WHERE rr.business_id = %s ORDER BY rr.recipient_id DESC")
    if limit:
        sql += " LIMIT " + str(int(limit))
    cur.execute(sql, (business_id,))
    return [{"rid": r["recipient_id"], "id": request_code(r["request_id"]), "category": r["category"],
             "description": r["description"], "req": parse_json(r["requirements_json"]),
             "date": to_iso(r["sent_at"]), "status": RECIPIENT_LABELS.get(r["status"], r["status"]),
             "profile_image": r["profile_image"]}
            for r in cur.fetchall()]


@app.route("/api/business/requests")
@login_required("business")
def business_requests():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT business_id FROM businesses WHERE user_id = %s", (session["user_id"],))
        mine = cur.fetchone()
        if not mine:
            return jsonify({"success": True, "requests": []})
        return jsonify({"success": True, "requests": business_request_rows(cur, mine["business_id"])})
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/requests/<int:recipient_id>/respond", methods=["POST"])
@login_required("business")
def respond_to_request(recipient_id):
    action = (request.get_json(silent=True) or {}).get("action")
    if action not in ("accept", "reject"):
        return fail("Invalid action.")
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT rr.status, rr.request_id, cu.user_id AS customer_user, b.business_name "
                    "FROM request_recipients rr JOIN businesses b ON b.business_id = rr.business_id "
                    "JOIN requests r ON r.request_id = rr.request_id "
                    "JOIN customers cu ON cu.customer_id = r.customer_id "
                    "WHERE rr.recipient_id = %s AND b.user_id = %s", (recipient_id, session["user_id"]))
        row = cur.fetchone()
        if not row:
            return fail("Request not found.", 404)
        if row["status"] != "new":
            return fail("You have already responded to this request.", 409)
        new_status = "accepted" if action == "accept" else "rejected"
        cur.execute("UPDATE request_recipients SET status = %s WHERE recipient_id = %s", (new_status, recipient_id))
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (row["customer_user"], row["business_name"] + " " + new_status + " your request "
                     + request_code(row["request_id"]) + "."))
        conn.commit()
        return jsonify({"success": True, "status": RECIPIENT_LABELS[new_status]})
    except Exception as error:
        conn.rollback()
        print("Respond error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/dashboard")
@login_required("business")
def business_dashboard():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT business_id, business_name FROM businesses WHERE user_id = %s", (session["user_id"],))
        b = cur.fetchone()
        if not b:
            return fail("Business profile not found.", 404)
        bid = b["business_id"]
        cur.execute(
            "SELECT (SELECT COUNT(*) FROM request_recipients WHERE business_id = %s AND status = 'new') AS new_count, "
            "(SELECT COUNT(*) FROM request_recipients WHERE business_id = %s AND status IN ('accepted','quoted')) AS accepted_count, "
            "(SELECT COUNT(*) FROM quotations q JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            " WHERE rr.business_id = %s) AS quote_count, "
            "(SELECT COUNT(*) FROM orders o JOIN quotations q ON q.quotation_id = o.quotation_id "
            " JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            " WHERE rr.business_id = %s AND o.status <> 'collected') AS order_count", (bid, bid, bid, bid))
        st = cur.fetchone()
        return jsonify({"success": True, "business_name": b["business_name"],
                        "stats": {"new": st["new_count"], "accepted": st["accepted_count"],
                                  "quoted": st["quote_count"], "active": st["order_count"]},
                        "recent": business_request_rows(cur, bid, 3)})
    finally:
        cur.close()
        conn.close()




# ---------- Quotations and orders ----------
ORDER_LABELS = {
    "confirmed": "Confirmed",
    "in_progress": "In Progress",
    "ready": "Ready for Collection",
    "collected": "Collected",
}
QUOTE_LABELS = {"pending": "Pending", "accepted": "Accepted", "rejected": "Rejected", "closed": "Closed"}


def business_quote_rows(cur, business_id):
    cur.execute(
        "SELECT q.quotation_id, q.quoted_price, q.product_description, q.estimated_days, "
        "q.validity_days, q.notes, q.status, q.created_at, rr.request_id "
        "FROM quotations q JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
        "WHERE rr.business_id = %s ORDER BY q.quotation_id DESC", (business_id,))
    return [{
        "id": row["quotation_id"], "request_id": row["request_id"],
        "request_code": request_code(row["request_id"]), "price": float(row["quoted_price"]),
        "description": row["product_description"], "days": row["estimated_days"],
        "validity_days": row["validity_days"], "notes": row["notes"] or "",
        "status": QUOTE_LABELS[row["status"]], "created_at": to_iso(row["created_at"])
    } for row in cur.fetchall()]


@app.route("/api/business/accepted-requests")
@login_required("business")
def accepted_business_requests():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        bid = current_business_id(cur)
        if not bid:
            return fail("Business profile not found.", 404)
        cur.execute(
            "SELECT rr.recipient_id, rr.request_id, r.description, r.requirements_json, "
            "c.name AS category, rr.status FROM request_recipients rr "
            "JOIN requests r ON r.request_id = rr.request_id "
            "JOIN categories c ON c.category_id = r.category_id "
            "LEFT JOIN quotations q ON q.recipient_id = rr.recipient_id "
            "WHERE rr.business_id = %s AND rr.status = 'accepted' AND q.quotation_id IS NULL "
            "ORDER BY rr.recipient_id DESC", (bid,))
        rows = cur.fetchall()
        return jsonify({"success": True, "requests": [{
            "recipient_id": r["recipient_id"], "request_id": r["request_id"],
            "id": request_code(r["request_id"]), "category": r["category"],
            "description": r["description"], "requirements": parse_json(r["requirements_json"])
        } for r in rows]})
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/quotations", methods=["GET", "POST"])
@login_required("business")
def business_quotations():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        bid = current_business_id(cur)
        if not bid:
            return fail("Business profile not found.", 404)
        if request.method == "GET":
            return jsonify({"success": True, "quotations": business_quote_rows(cur, bid)})

        data = request.get_json(silent=True) or {}
        try:
            recipient_id = int(data.get("recipient_id"))
            price = float(data.get("price"))
            days = int(data.get("days"))
            validity = int(data.get("validity_days"))
        except (TypeError, ValueError):
            return fail("Enter a valid request, price, completion time and validity.")
        description = str(data.get("description", "")).strip()
        notes = str(data.get("notes", "")).strip()
        if price <= 0 or price > 99999999 or days < 1 or days > 365 or validity not in (3, 7, 14, 30):
            return fail("Price, completion time or validity is outside the allowed range.")
        if not description or len(description) > 2000 or len(notes) > 1000:
            return fail("Enter a valid product description and shorter notes.")

        cur.execute(
            "SELECT rr.request_id, rr.status, cu.user_id AS customer_user_id "
            "FROM request_recipients rr JOIN requests r ON r.request_id = rr.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id "
            "WHERE rr.recipient_id = %s AND rr.business_id = %s FOR UPDATE",
            (recipient_id, bid))
        rec = cur.fetchone()
        if not rec:
            return fail("Accepted request not found.", 404)
        if rec["status"] != "accepted":
            return fail("Only an accepted request can receive a quotation.", 409)
        cur.execute("SELECT quotation_id FROM quotations WHERE recipient_id = %s", (recipient_id,))
        if cur.fetchone():
            return fail("A quotation has already been submitted for this request.", 409)

        cur.execute(
            "INSERT INTO quotations (recipient_id, quoted_price, product_description, estimated_days, validity_days, notes) "
            "VALUES (%s, %s, %s, %s, %s, %s)",
            (recipient_id, price, description, days, validity, notes or None))
        cur.execute("UPDATE request_recipients SET status = 'quoted' WHERE recipient_id = %s", (recipient_id,))
        cur.execute("UPDATE requests SET status = 'quotations_received' WHERE request_id = %s", (rec["request_id"],))
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (rec["customer_user_id"], "A new quotation was received for " + request_code(rec["request_id"]) + "."))
        conn.commit()
        return jsonify({"success": True, "message": "Quotation submitted.", "quotation_id": cur.lastrowid}), 201
    except Exception as error:
        conn.rollback()
        print("Business quotations error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/customer/quotations")
@login_required("customer")
def customer_quotations():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute(
            "SELECT q.quotation_id, q.quoted_price, q.product_description, q.estimated_days, "
            "q.validity_days, q.notes, q.status, q.created_at, b.business_name, r.request_id "
            "FROM quotations q JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            "JOIN businesses b ON b.business_id = rr.business_id "
            "JOIN requests r ON r.request_id = rr.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id "
            "WHERE cu.user_id = %s ORDER BY q.quotation_id DESC", (session["user_id"],))
        rows = cur.fetchall()
        return jsonify({"success": True, "quotations": [{
            "id": r["quotation_id"], "request_id": r["request_id"],
            "request_code": request_code(r["request_id"]), "business": r["business_name"],
            "product": r["product_description"], "price": float(r["quoted_price"]),
            "days": r["estimated_days"], "validity_days": r["validity_days"],
            "validity": str(r["validity_days"]) + " days", "notes": r["notes"] or "",
            "status": QUOTE_LABELS[r["status"]], "created_at": to_iso(r["created_at"])
        } for r in rows]})
    finally:
        cur.close()
        conn.close()


@app.route("/api/quotations/<int:quotation_id>/decision", methods=["POST"])
@login_required("customer")
def quotation_decision(quotation_id):
    action = (request.get_json(silent=True) or {}).get("action")
    if action not in ("accept", "reject"):
        return fail("Choose accept or reject.")
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute(
            "SELECT q.quotation_id, q.recipient_id, q.quoted_price, q.estimated_days, q.status, "
            "rr.request_id, rr.business_id, b.user_id AS business_user_id, b.business_name, "
            "cu.customer_id, cu.user_id AS customer_user_id "
            "FROM quotations q JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            "JOIN businesses b ON b.business_id = rr.business_id "
            "JOIN requests r ON r.request_id = rr.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id "
            "WHERE q.quotation_id = %s AND cu.user_id = %s FOR UPDATE",
            (quotation_id, session["user_id"]))
        q = cur.fetchone()
        if not q:
            return fail("Quotation not found.", 404)
        if q["status"] != "pending":
            return fail("This quotation has already been answered.", 409)

        # Lock the parent request so two different quotations for the same request
        # cannot both create an order concurrently.
        cur.execute("SELECT request_id FROM requests WHERE request_id = %s FOR UPDATE", (q["request_id"],))
        cur.fetchone()

        if action == "reject":
            cur.execute("UPDATE quotations SET status = 'rejected' WHERE quotation_id = %s", (quotation_id,))
            cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                        (q["business_user_id"], "Your quotation for " + request_code(q["request_id"]) + " was rejected."))
            conn.commit()
            return jsonify({"success": True, "message": "Quotation rejected."})

        cur.execute("SELECT order_id FROM orders WHERE request_id = %s FOR UPDATE", (q["request_id"],))
        if cur.fetchone():
            return fail("An order has already been created for this request.", 409)
        cur.execute("UPDATE quotations SET status = 'accepted' WHERE quotation_id = %s", (quotation_id,))
        cur.execute("UPDATE quotations SET status = 'closed' WHERE quotation_id <> %s AND status = 'pending' "
                    "AND recipient_id IN (SELECT recipient_id FROM request_recipients WHERE request_id = %s)",
                    (quotation_id, q["request_id"]))
        order_date = date.today()
        expected_date = order_date + timedelta(days=q["estimated_days"])
        cur.execute(
            "INSERT INTO orders (quotation_id, request_id, order_date, expected_date, status) "
            "VALUES (%s, %s, %s, %s, 'confirmed')",
            (quotation_id, q["request_id"], order_date, expected_date))
        order_id = cur.lastrowid
        cur.execute("INSERT INTO order_status_history (order_id, status, changed_by) VALUES (%s, 'confirmed', %s)",
                    (order_id, session["user_id"]))
        cur.execute("UPDATE requests SET status = 'order_created' WHERE request_id = %s", (q["request_id"],))
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (session["user_id"], "Quotation accepted. Order ORD-" + str(1000 + order_id) + " was created."))
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (q["business_user_id"], "Your quotation was accepted. Order ORD-" + str(1000 + order_id) + " was created."))
        conn.commit()
        return jsonify({"success": True, "message": "Quotation accepted and order created.",
                        "order_id": order_id, "order_code": "ORD-" + str(1000 + order_id)}), 201
    except Exception as error:
        conn.rollback()
        print("Quotation decision error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


def order_rows(cur, role, user_id):
    if role == "customer":
        sql = (
            "SELECT o.order_id, o.order_date, o.expected_date, o.status, q.quoted_price, "
            "q.product_description, b.business_name, r.request_id, "
            "u.full_name AS customer_name, u.phone AS customer_phone, cu.address AS customer_address "
            "FROM orders o JOIN quotations q ON q.quotation_id = o.quotation_id "
            "JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            "JOIN businesses b ON b.business_id = rr.business_id "
            "JOIN requests r ON r.request_id = o.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id WHERE cu.user_id = %s "
            "ORDER BY o.order_id DESC")
    else:
        sql = (
            "SELECT o.order_id, o.order_date, o.expected_date, o.status, q.quoted_price, "
            "q.product_description, b.business_name, r.request_id, "
            "u.full_name AS customer_name, u.phone AS customer_phone, cu.address AS customer_address "
            "FROM orders o JOIN quotations q ON q.quotation_id = o.quotation_id "
            "JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            "JOIN businesses b ON b.business_id = rr.business_id "
            "JOIN requests r ON r.request_id = o.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id "
            "JOIN users u ON u.user_id = cu.user_id "
            "WHERE b.user_id = %s ORDER BY o.order_id DESC")
    cur.execute(sql, (user_id,))
    rows = cur.fetchall()
    result = []
    for r in rows:
        cur.execute("SELECT status, changed_at FROM order_status_history WHERE order_id = %s ORDER BY history_id", (r["order_id"],))
        history = cur.fetchall()
        result.append({
            "id": "ORD-" + str(1000 + r["order_id"]), "order_id": r["order_id"],
            "request_code": request_code(r["request_id"]), "business": r["business_name"],
            "product": r["product_description"], "amount": float(r["quoted_price"]),
            "orderDate": to_iso(r["order_date"]), "expected": to_iso(r["expected_date"]),
            "status": ORDER_LABELS[r["status"]], "step": ["confirmed", "in_progress", "ready", "collected"].index(r["status"]),
            "history": [{"status": ORDER_LABELS[h["status"]], "date": to_iso(h["changed_at"])} for h in history]
        })
        if role == "business":
            result[-1].update(customerName=r["customer_name"], customerPhone=r["customer_phone"],
                              customerAddress=r["customer_address"])
    return result


@app.route("/api/customer/orders")
@login_required("customer")
def customer_orders():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        return jsonify({"success": True, "orders": order_rows(cur, "customer", session["user_id"])})
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/orders")
@login_required("business")
def business_orders():
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        return jsonify({"success": True, "orders": order_rows(cur, "business", session["user_id"])})
    finally:
        cur.close()
        conn.close()


@app.route("/api/business/orders/<int:order_id>/status", methods=["POST"])
@login_required("business")
def update_order_status(order_id):
    data = request.get_json(silent=True) or {}
    requested = data.get("status")
    allowed = {"confirmed": "in_progress", "in_progress": "ready", "ready": "collected"}
    if requested not in ("in_progress", "ready", "collected"):
        return fail("Invalid order status.")
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute(
            "SELECT o.status, r.request_id, cu.user_id AS customer_user_id "
            "FROM orders o JOIN quotations q ON q.quotation_id = o.quotation_id "
            "JOIN request_recipients rr ON rr.recipient_id = q.recipient_id "
            "JOIN businesses b ON b.business_id = rr.business_id "
            "JOIN requests r ON r.request_id = o.request_id "
            "JOIN customers cu ON cu.customer_id = r.customer_id "
            "WHERE o.order_id = %s AND b.user_id = %s FOR UPDATE",
            (order_id, session["user_id"]))
        row = cur.fetchone()
        if not row:
            return fail("Order not found.", 404)
        if allowed.get(row["status"]) != requested:
            return fail("Order progress must be updated one step at a time.", 409)
        cur.execute("UPDATE orders SET status = %s WHERE order_id = %s", (requested, order_id))
        cur.execute("INSERT INTO order_status_history (order_id, status, changed_by) VALUES (%s, %s, %s)",
                    (order_id, requested, session["user_id"]))
        label = ORDER_LABELS[requested]
        cur.execute("INSERT INTO notifications (user_id, message) VALUES (%s, %s)",
                    (row["customer_user_id"], "Order ORD-" + str(1000 + order_id) + " status updated: " + label + "."))
        conn.commit()
        return jsonify({"success": True, "status": label})
    except Exception as error:
        conn.rollback()
        print("Update order status error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


# ---------- Admin: lists, counts, edit, activate / deactivate ----------
ADMIN_LISTS = {
    "customers": "SELECT u.user_id AS id, u.full_name AS name, u.email, u.phone, u.status "
                 "FROM users u WHERE u.role = 'customer' ORDER BY u.user_id DESC",
    "owners": "SELECT u.user_id AS id, u.full_name AS name, u.email, b.business_name AS business, u.status "
              "FROM users u LEFT JOIN businesses b ON b.user_id = u.user_id "
              "WHERE u.role = 'business' ORDER BY u.user_id DESC",
    "profiles": "SELECT b.business_id AS id, b.business_name AS business, c.name AS category, "
                "b.city, b.district, b.status FROM businesses b "
                "JOIN categories c ON c.category_id = b.category_id ORDER BY b.business_id DESC",
    "categories": "SELECT category_id AS id, name, status FROM categories ORDER BY category_id",
}
ADMIN_TOGGLE = {
    "customers": "UPDATE users SET status = IF(status = 'active', 'inactive', 'active') WHERE user_id = %s AND role = 'customer'",
    "owners": "UPDATE users SET status = IF(status = 'active', 'inactive', 'active') WHERE user_id = %s AND role = 'business'",
    "profiles": "UPDATE businesses SET status = IF(status = 'active', 'inactive', 'active') WHERE business_id = %s",
    "categories": "UPDATE categories SET status = IF(status = 'active', 'inactive', 'active') WHERE category_id = %s",
}
ADMIN_EDIT_FIELDS = {
    "customers": ["name", "email", "phone"],
    "owners": ["name", "email", "business"],
    "profiles": ["business", "city", "district"],
    "categories": ["name"],
}


@app.route("/api/admin/stats")
@login_required("admin")
def admin_stats():
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT (SELECT COUNT(*) FROM users WHERE role = 'customer'), "
                    "(SELECT COUNT(*) FROM businesses), (SELECT COUNT(*) FROM requests), "
                    "(SELECT COUNT(*) FROM orders)")
        row = cur.fetchone()
        return jsonify({"success": True, "customers": row[0], "businesses": row[1],
                        "requests": row[2], "orders": row[3]})
    finally:
        cur.close()
        conn.close()


@app.route("/api/admin/<kind>")
@login_required("admin")
def admin_list(kind):
    if kind not in ADMIN_LISTS:
        return fail("Unknown list.", 404)
    conn = get_connection()
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute(ADMIN_LISTS[kind])
        rows = cur.fetchall()
        for row in rows:
            row["status"] = str(row["status"]).capitalize()
        return jsonify({"success": True, "rows": rows})
    finally:
        cur.close()
        conn.close()


@app.route("/api/admin/status", methods=["POST"])
@login_required("admin")
def admin_status():
    data = request.get_json(silent=True) or {}
    sql = ADMIN_TOGGLE.get(data.get("type"))
    record_id = str(data.get("id", ""))
    if not sql or not record_id.isdigit():
        return fail("Invalid request.")
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute(sql, (int(record_id),))
        conn.commit()
        if cur.rowcount == 0:
            return fail("Record not found.", 404)
        return jsonify({"success": True})
    except Exception as error:
        conn.rollback()
        print("Admin status error:", error)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


@app.route("/api/admin/update", methods=["POST"])
@login_required("admin")
def admin_update():
    data = request.get_json(silent=True) or {}
    kind = data.get("type")
    record_id = str(data.get("id", ""))
    fields = data.get("data") or {}
    if kind not in ADMIN_EDIT_FIELDS or not record_id.isdigit():
        return fail("Invalid request.")
    values = {name: str(fields.get(name, "")).strip() for name in ADMIN_EDIT_FIELDS[kind]}
    if any(v == "" for v in values.values()):
        return fail("All fields are required.")
    if "email" in values and not EMAIL_RE.match(values["email"]):
        return fail("Enter a valid email address.")
    if "phone" in values and not PHONE_RE.match(values["phone"]):
        return fail("Enter a valid phone number.")
    rid = int(record_id)

    conn = get_connection()
    cur = conn.cursor()
    try:
        if kind == "customers":
            cur.execute("UPDATE users SET full_name = %s, email = %s, phone = %s "
                        "WHERE user_id = %s AND role = 'customer'",
                        (values["name"], values["email"].lower(), values["phone"], rid))
        elif kind == "owners":
            cur.execute("UPDATE users SET full_name = %s, email = %s WHERE user_id = %s AND role = 'business'",
                        (values["name"], values["email"].lower(), rid))
            cur.execute("UPDATE businesses SET business_name = %s WHERE user_id = %s", (values["business"], rid))
        elif kind == "profiles":
            cur.execute("UPDATE businesses SET business_name = %s, city = %s, district = %s WHERE business_id = %s",
                        (values["business"], values["city"], values["district"], rid))
        else:
            cur.execute("UPDATE categories SET name = %s WHERE category_id = %s", (values["name"], rid))
        conn.commit()
        return jsonify({"success": True, "message": "Saved."})
    except Exception as error:
        conn.rollback()
        print("Admin update error:", error)
        if "Duplicate" in str(error):
            return fail("That value already exists.", 409)
        return fail("Server error. Please try again.", 500)
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    app.run(debug=True)



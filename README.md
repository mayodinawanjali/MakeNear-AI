# MakeNear AI
**Local Custom Product Matching and Quotation System**

Developed by: [Mayodi Nawanjali] ([2022/ICTS/106])  
Module: TICT3153 Software Engineering

A student Software Engineering project using HTML, CSS, JavaScript, Bootstrap 5, Python Flask and MySQL (XAMPP).

## Main workflow

1. Customer registers and logs in.
2. Customer describes a custom product under Tailoring or Woodworking.
3. The system extracts structured requirements. If `GEMINI_API_KEY` is configured, it uses Gemini through the Flask backend. Without a key, it clearly labels a local rule-based demonstration fallback.
4. Customer reviews and confirms the requirements. Flask validates the data and saves the request in MySQL.
5. Python matches active businesses by category, business skills and customer address.
6. Customer selects businesses and sends the request. The selected business owners can accept or reject it.
7. An owner submits a quotation for an accepted request.
8. Customer views and compares quotations, then accepts or rejects them.
9. Accepting a quotation creates one order for that request in a database transaction. Other pending quotations for that request are closed.
10. The business updates order progress: Confirmed → In Progress → Ready for Collection → Collected. The customer sees the same order status and notifications.

## Requirements

- Windows 10/11
- Python 3.10 or newer
- XAMPP (MySQL / MariaDB)
- VS Code
- Google Chrome
- Internet connection for CDN assets and optional Gemini API

## Database setup

1. Open XAMPP and start **MySQL**. Apache is only needed for phpMyAdmin.
2. Open `http://localhost/phpmyadmin`.
3. Create/import the schema from `database/schema.sql` into a database named `makenear_ai`.
4. The schema creates 11 tables, including `order_status_history`, and inserts Tailoring and Woodworking.
5. If you already have the 11-table database, do not re-import the schema or drop the database; that could overwrite existing project data.

Default XAMPP MySQL settings are in `backend/config.py` (host `localhost`, user `root`, blank password). Change them if your local MySQL credentials differ.

## Python setup

Open the `MakeNear-AI` folder in VS Code. In the VS Code PowerShell terminal:

```powershell
python -m venv venv
Set-ExecutionPolicy -Scope Process Bypass
.\venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope Process Bypass`, then activate again.

## Run the application

With MySQL green in XAMPP and the virtual environment active:

```powershell
cd backend
python test_db.py
python app.py
```

Keep this terminal open. Visit `http://127.0.0.1:5000` in Chrome. Do not use Live Server for backend testing.

Create an administrator from a second VS Code terminal (while Flask is running) or before starting Flask:

```powershell
cd C:\path\to\MakeNear-AI
.\venv\Scripts\Activate.ps1
cd backend
python create_admin.py
```

The password prompt does not display characters while typing. This is normal.

## Optional: enable real Gemini requirement extraction

The API key must remain on the Flask server. Never put it in JavaScript, HTML, GitHub, or a message to anyone.

You can either set the key in the terminal (steps below) or create a `.env` file in the project root containing `GEMINI_API_KEY=your_key`. Do not upload `.env` to GitHub.

1. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. In the same PowerShell terminal that will run Flask, set the key:

```powershell
$env:GEMINI_API_KEY="PASTE_YOUR_KEY_HERE"
```

3. Optionally choose a supported model:

```powershell
$env:GEMINI_MODEL="gemini-3.8-flash"
```

4. Start Flask in that same terminal:

```powershell
python app.py
```

The key is available only to that terminal session. If no key is configured, the request form uses the local rule-based fallback and labels it as a demonstration result. API availability, model access and free-tier limits depend on Google's current account and service terms. See the [official Gemini API getting-started guide](https://ai.google.dev/gemini-api/docs/get-started).

## Test workflow

Use separate browser profiles (normal Chrome and Incognito) to remain logged in as a customer and a business at the same time.

1. Register a customer and a business. Choose the same category for the test.
2. Log in as the business, open Business Profile, add skills such as `Shirt, Suit, Alterations`, and save.
3. Log in as the customer and create a request with a clear product type, for example: `I need a formal blue cotton shirt, size M, long sleeves`.
4. Review and confirm the extracted requirements.
5. Select the matching business and send the request.
6. Log in as the business, open Incoming Requests, and accept it.
7. Open Submit Quotation, select the accepted request, and submit a price, description, completion days and validity.
8. Log in as the customer, open Quotations, compare available quotations and accept one.
9. Open My Orders as the customer. The new order should be shown.
10. Log in as the business, open My Orders and update progress one step at a time. Refresh the customer's My Orders page to see the changes.
11. Verify rows in `quotations`, `orders`, `order_status_history` and `notifications` through phpMyAdmin.

## Backend API overview

- Public: `/api/public/businesses`
- Settings: `GET/PUT /api/customer/profile`, `POST /api/account/password`, `/api/profile/image`
- Authentication: `/api/register/customer`, `/api/register/business`, `/api/login`, `/api/admin/login`, `/api/logout`, `/api/me`
- AI extraction: `POST /api/ai/extract` (Gemini key required; local fallback is in the browser)
- Customer requests: `POST/GET /api/requests`, `/api/requests/<id>/matches`, `/api/requests/<id>/send`
- Business request handling: `/api/business/requests`, `/api/business/requests/<recipient_id>/respond`
- Business quotations: `GET/POST /api/business/quotations`, `/api/business/accepted-requests`
- Customer quotations: `/api/customer/quotations`, `POST /api/quotations/<id>/decision`
- Orders: `/api/customer/orders`, `/api/business/orders`, `POST /api/business/orders/<id>/status`
- Admin: `/api/admin/stats`, `/api/admin/<kind>`, `/api/admin/status`, `/api/admin/update`

## Current scope and limitations

Included: customer/business/admin accounts, category-based profiles, business skills, rule-based matching, customer requests, request acceptance/rejection, quotations, quotation comparison, order creation, order progress, notifications and admin account/profile management.

Not included by design: online payments, delivery/driver tracking, real-time GPS, image recognition, automatic design generation, ML model training, automatic cost estimation or cost prediction, chat and social features.

Reference-image preview is available on the request form; image persistence and protected image delivery are not yet connected to the backend. Customers can edit their profile, and users can change their password; both are saved in MySQL. The homepage lists active registered businesses. Some admin settings remain demonstration-only. Forgot-password email delivery is not implemented.

## Security and deployment

This project is intended for local development and academic demonstration. Flask's built-in server and debug mode are not for public production deployment. Set a strong `FLASK_SECRET_KEY`, keep API keys outside the source code, use a non-root MySQL account for deployment, and disable debug mode before any public hosting.

# Simple test. Start the server first (python app.py), then run:  python test_api.py
import time
import requests

URL = "http://127.0.0.1:5000"
s = requests.Session()
email = f"test{int(time.time())}@example.com"


def show(title, response):
    print(f"{title}: {response.status_code} {response.json()}")


customer = {"full_name": "Test Customer", "email": email, "phone": "0771234567",
            "address": "Kandy", "password": "password123", "confirm_password": "password123"}

show("1. Register customer      ", s.post(URL + "/api/register/customer", json=customer))
show("2. Register same email    ", s.post(URL + "/api/register/customer", json=customer))   # should fail (409)
show("3. Login wrong role       ", s.post(URL + "/api/login", json={"email": email, "password": "password123", "role": "admin"}))  # should fail (401)
show("4. Login wrong password   ", s.post(URL + "/api/login", json={"email": email, "password": "wrongpass1", "role": "customer"}))  # should fail (401)
show("5. Login correct          ", s.post(URL + "/api/login", json={"email": email, "password": "password123", "role": "customer"}))   # should work
show("6. Who am I               ", s.get(URL + "/api/me"))
show("7. Logout                 ", s.post(URL + "/api/logout"))
show("8. Who am I after logout  ", s.get(URL + "/api/me"))   # should fail (401)

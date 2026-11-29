"""Reviews, saved addresses, featured products, profile photo/bio and preferences."""

from datetime import date, timedelta

from tests.conftest import auth_headers
from tests.test_module4 import ADDRESS, add_product, put_cart


# ---------------- reviews ----------------

def test_reviews_one_per_user_rating_summary_and_verified(client, db):
    pid = add_product(db, price=10, stock=5)
    buyer = auth_headers(client, email="buyer@test.com")
    other = auth_headers(client, email="other@test.com")
    put_cart(client, buyer, pid, 1)
    client.post("/api/orders", headers=buyer, json={"shippingAddress": ADDRESS, "paymentMethod": "TEST_PAYMENT"})

    r1 = client.post(f"/api/products/{pid}/reviews", headers=buyer, json={"rating": 5, "comment": "Great"}).json()
    assert r1["verifiedPurchase"] is True
    r2 = client.post(f"/api/products/{pid}/reviews", headers=other, json={"rating": 2}).json()
    assert r2["verifiedPurchase"] is False
    # writing again updates the same review
    again = client.post(f"/api/products/{pid}/reviews", headers=buyer, json={"rating": 4, "comment": "Good"}).json()
    assert again["id"] == r1["id"] and again["rating"] == 4

    assert len(client.get(f"/api/products/{pid}/reviews").json()) == 2
    product = client.get(f"/api/products/{pid}").json()
    assert product["ratingAverage"] == 3.0 and product["ratingCount"] == 2

    assert client.post(f"/api/products/{pid}/reviews", headers=buyer, json={"rating": 6}).status_code == 422
    assert client.delete(f"/api/reviews/{r1['id']}", headers=other).status_code == 403
    assert client.delete(f"/api/reviews/{r1['id']}", headers=buyer).status_code == 204


# ---------------- addresses ----------------

def test_addresses_default_handling_and_privacy(client):
    user = auth_headers(client)
    first = client.post("/api/addresses", headers=user, json={**ADDRESS, "label": "Home"}).json()
    assert first["isDefault"] is True  # the first address becomes the default
    second = client.post("/api/addresses", headers=user, json={**ADDRESS, "label": "Work", "isDefault": True}).json()
    addresses = client.get("/api/addresses", headers=user).json()
    assert [a["label"] for a in addresses] == ["Work", "Home"] and addresses[0]["isDefault"]
    assert not next(a for a in addresses if a["label"] == "Home")["isDefault"]

    client.delete(f"/api/addresses/{second['id']}", headers=user)
    assert client.get("/api/addresses", headers=user).json()[0]["isDefault"] is True  # Home is default again

    other = auth_headers(client, email="other@test.com")
    assert client.get("/api/addresses", headers=other).json() == []
    assert client.delete(f"/api/addresses/{first['id']}", headers=other).status_code == 404
    assert client.post("/api/addresses", headers=user, json={"label": "x"}).status_code == 422


# ---------------- featured products ----------------

def test_featured_products_with_end_date(client, db, admin_headers):
    a = add_product(db, "A")
    b = add_product(db, "B")
    c = add_product(db, "C")
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    client.put(f"/api/products/{a}", headers=admin_headers, json={"featured": True})
    client.put(f"/api/products/{b}", headers=admin_headers, json={"featured": True, "featuredUntil": yesterday})
    featured = client.get("/api/products?featured=true").json()
    assert [p["name"] for p in featured] == ["A"]  # B's featured period ended, C is not featured
    assert client.get(f"/api/products/{c}").json()["isFeaturedNow"] is False


# ---------------- profile ----------------

def test_profile_photo_bio_and_preferences(client):
    user = auth_headers(client)
    me = client.put("/api/auth/me", headers=user, json={
        "avatarUrl": "data:image/png;base64,AAAA", "bio": "  Dog lover  ",
        "preferences": {"feeding_reminders": False, "language": "he", "hacked": True},
    }).json()
    assert me["avatarUrl"].startswith("data:image") and me["bio"] == "Dog lover"
    assert me["preferences"] == {"feeding_reminders": False, "language": "he"}  # unknown keys ignored

    me = client.put("/api/auth/me", headers=user, json={"preferences": {"vet_reminders": True}}).json()
    assert me["preferences"] == {"feeding_reminders": False, "language": "he", "vet_reminders": True}  # merged

    # the post feed shows the author's photo
    client.post("/api/posts", headers=user, json={"content": "hi"})
    assert client.get("/api/posts", headers=user).json()[0]["authorAvatar"].startswith("data:image")


# ---------------- habits + dashboard summary ----------------

def test_habits_and_health_score_summary(client):
    owner = auth_headers(client)
    pet = client.post("/api/pets", headers=owner, json={"name": "Rex", "species": "dog"}).json()["id"]
    today = date.today().isoformat()

    empty = client.get(f"/api/pets/{pet}/summary?date={today}", headers=owner).json()
    assert empty["healthScore"] < 50 and empty["recentActivity"] == []

    walk = client.post(f"/api/pets/{pet}/habits", headers=owner, json={"activity": "WALK", "durationMinutes": 30, "activityDate": today})
    assert walk.status_code == 201
    assert client.post(f"/api/pets/{pet}/habits", headers=owner, json={"activity": "SWIM", "durationMinutes": 5, "activityDate": today}).status_code == 422
    client.post(f"/api/pets/{pet}/vaccinations", headers=owner, json={"vaccineName": "Rabies", "dateAdministered": today, "nextDueDate": (date.today() + timedelta(days=300)).isoformat()})
    client.post(f"/api/pets/{pet}/weights", headers=owner, json={"weightKg": 20, "recordedDate": today})
    client.post(f"/api/pets/{pet}/treatments", headers=owner, json={"kind": "VET_VISIT", "diagnosis": "Checkup", "treatmentDate": today})
    meal = client.post(f"/api/pets/{pet}/feeding", headers=owner, json={"mealName": "Breakfast", "time": "07:00", "food": "Dry"}).json()
    client.post(f"/api/pets/{pet}/feeding/{meal['id']}/fed", headers=owner, json={"date": today})

    full = client.get(f"/api/pets/{pet}/summary?date={today}", headers=owner).json()
    assert full["healthScore"] == 100
    assert {a["type"] for a in full["recentActivity"]} >= {"HABIT", "VACCINATION", "WEIGHT", "VET_VISIT", "FEEDING"}
    stranger = auth_headers(client, email="stranger@test.com")
    assert client.get(f"/api/pets/{pet}/summary", headers=stranger).status_code == 403

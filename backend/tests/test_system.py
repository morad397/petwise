"""System settings (maintenance, sign-up, notifications, appointment reminders) and pet recommendations."""

from datetime import date, timedelta

from tests.conftest import auth_headers, register
from tests.test_module2 import book, open_clinic, owner, staff_for  # noqa: F401  (owner is a fixture)

SETTINGS = {
    "appName": "PetWise", "supportEmail": "help@petwise.test", "maintenanceMode": False,
    "registrationEnabled": True, "notificationsEnabled": True, "appointmentReminders": True,
}


def save(client, admin_headers, **changes):
    res = client.put("/api/admin/settings", headers=admin_headers, json={**SETTINGS, **changes})
    assert res.status_code == 200, res.text
    return res.json()


def test_settings_defaults_permissions_and_log(client, db, admin_headers):
    public = client.get("/api/system/settings").json()  # no login needed
    assert public["registrationEnabled"] is True and public["maintenanceMode"] is False
    assert "notificationsEnabled" not in public

    user = auth_headers(client)
    assert client.get("/api/admin/settings", headers=user).status_code == 403
    assert client.put("/api/admin/settings", headers=user, json=SETTINGS).status_code == 403

    save(client, admin_headers, supportEmail="team@petwise.test")
    assert client.get("/api/system/settings").json()["supportEmail"] == "team@petwise.test"
    assert db.activity_log.find_one({"action": "System Settings Updated"})["target"] == "support_email"


def test_registration_closed(client, admin_headers):
    save(client, admin_headers, registrationEnabled=False)
    res = register(client, email="late@test.com")
    assert res.status_code == 403 and "closed" in res.json()["detail"]
    save(client, admin_headers, registrationEnabled=True)
    assert register(client, email="late@test.com").status_code == 201


def test_maintenance_blocks_everyone_but_admins(client, admin_headers):
    user = auth_headers(client)
    save(client, admin_headers, maintenanceMode=True)

    assert client.get("/api/pets", headers=user).status_code == 503  # already logged in
    login = client.post("/api/auth/login", json={"email": "owner@test.com", "password": "secret123"})
    assert login.status_code == 503 and "maintenance" in login.json()["detail"]
    assert register(client, email="new@test.com").status_code == 503
    assert client.get("/api/admin/settings", headers=admin_headers).status_code == 200  # admin still works

    save(client, admin_headers, maintenanceMode=False)
    assert client.get("/api/pets", headers=user).status_code == 200


def test_notifications_and_appointment_reminders_can_be_turned_off(client, db, admin_headers, owner):  # noqa: F811
    headers, pet_id = owner
    clinic_id = open_clinic(db)
    vet = staff_for(client, clinic_id)
    save(client, admin_headers, notificationsEnabled=False, appointmentReminders=False)

    appt = book(client, headers, pet_id, clinic_id, "10:00").json()
    client.post(f"/api/appointments/{appt['id']}/status", headers=vet, json={"status": "CONFIRMED"})
    assert db.notifications.count_documents({}) == 0
    assert client.get("/api/reminders", headers=headers).json() == []

    save(client, admin_headers)  # back on
    appt2 = book(client, headers, pet_id, clinic_id, "09:00").json()
    assert "id" in appt2, appt2
    client.post(f"/api/appointments/{appt2['id']}/status", headers=vet, json={"status": "CONFIRMED"})
    assert db.notifications.count_documents({}) > 0
    assert len(client.get("/api/reminders", headers=headers).json()) == 1


def tips_for(client, headers, pet_id, day):
    res = client.get(f"/api/pets/{pet_id}/recommendations?date={day}", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_recommendations_follow_the_records(client, owner):  # noqa: F811
    headers, pet_id = owner  # Rex, a dog, with no records yet
    today = date.today()
    t = today.isoformat()

    data = tips_for(client, headers, pet_id, t)
    titles = [r["title"] for r in data["recommendations"]]
    assert data["recommendations"][0]["priority"] == "HIGH" and titles[0] == "Add vaccination records"
    assert "No vet visit in the last 12 months" in titles
    assert "Record a new weight" in titles and "Set up a feeding schedule" in titles
    assert data["recommendations"][0]["actionPath"] == f"/pets/{pet_id}/medical"

    # overdue vaccine, a 12% weight gain, and enough walking this week
    base = f"/api/pets/{pet_id}"
    client.post(f"{base}/vaccinations", headers=headers, json={
        "vaccineName": "Rabies", "dateAdministered": (today - timedelta(days=400)).isoformat(),
        "nextDueDate": (today - timedelta(days=5)).isoformat()})
    client.post(f"{base}/weights", headers=headers, json={"weightKg": 20, "recordedDate": (today - timedelta(days=20)).isoformat()})
    client.post(f"{base}/weights", headers=headers, json={"weightKg": 22.4, "recordedDate": t})
    client.post(f"{base}/habits", headers=headers, json={"activity": "WALK", "durationMinutes": 240, "activityDate": t})
    client.post(f"{base}/treatments", headers=headers, json={"kind": "VET_VISIT", "diagnosis": "Checkup", "treatmentDate": t})

    titles = [r["title"] for r in tips_for(client, headers, pet_id, t)["recommendations"]]
    assert "Rabies is overdue" in titles
    assert "Rex gained 12% since the last weighing" in titles
    assert not any("vet visit" in x for x in titles)
    assert not any(x.startswith("More walks") for x in titles)

    # another user cannot read Rex's tips
    other = auth_headers(client, email="other@test.com")
    assert client.get(f"{base}/recommendations", headers=other).status_code in (403, 404)

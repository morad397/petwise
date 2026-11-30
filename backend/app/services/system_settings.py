"""Application settings the admin changes on the System page (stored in `settings`, _id "system")."""

from pymongo.database import Database

SYSTEM_ID = "system"

DEFAULTS = {
    "app_name": "PetWise",
    "support_email": "support@petwise.com",
    "maintenance_mode": False,  # only administrators can use the app
    "registration_enabled": True,  # new users can sign up
    "notifications_enabled": True,  # in-app notifications are created
    "appointment_reminders": True,  # a reminder is added when an appointment is confirmed
}


def get_system_settings(db: Database) -> dict:
    doc = db.settings.find_one({"_id": SYSTEM_ID}) or {}
    return {key: doc.get(key, default) for key, default in DEFAULTS.items()}


MAINTENANCE_MESSAGE = "PetWise is under maintenance. Please try again later."

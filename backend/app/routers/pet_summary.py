"""Dashboard summary for one pet: health score (Pet.calculateHealthScore) and recent activity."""

from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from pymongo.database import Database

from app.core.access import get_pet_or_error
from app.core.deps import get_current_user
from app.database import get_db
from app.schemas.common import CamelModel

router = APIRouter(prefix="/pets/{pet_id}", tags=["Pets"])


class ScorePart(CamelModel):
    label: str
    points: int
    max_points: int
    tip: Optional[str] = None


class ActivityItem(CamelModel):
    type: str
    icon: str
    label: str
    date: str  # "YYYY-MM-DD"


class PetSummaryOut(CamelModel):
    health_score: int
    score_parts: List[ScorePart]
    recent_activity: List[ActivityItem]
    next_appointment_date: Optional[str] = None


def calculate_health_score(db: Database, pet: dict, today: date) -> List[dict]:
    """A simple care score out of 100: is the pet's care up to date?

    It is not a medical diagnosis; it only checks that care is being recorded on time.
    """
    pid, t = pet["_id"], today.isoformat()
    parts = []

    vaccinations = list(db.vaccinations.find({"pet_id": pid}))
    overdue = [v for v in vaccinations if v.get("next_due_date") and v["next_due_date"] < t]
    if not vaccinations:
        parts.append(("Vaccinations", 10, 30, "Add the pet's vaccinations"))
    elif overdue:
        parts.append(("Vaccinations", 5, 30, f"{overdue[0]['vaccine_name']} is overdue"))
    else:
        parts.append(("Vaccinations", 30, 30, None))

    year_ago = (today - timedelta(days=365)).isoformat()
    visited = db.treatments.find_one({"pet_id": pid, "kind": "VET_VISIT", "treatment_date": {"$gte": year_ago, "$lte": t}})
    parts.append(("Vet visit in the last year", 25 if visited else 0, 25, None if visited else "Book a yearly checkup"))

    two_months_ago = (today - timedelta(days=60)).isoformat()
    weighed = db.weights.find_one({"pet_id": pid, "recorded_date": {"$gte": two_months_ago}})
    parts.append(("Weight recorded (last 2 months)", 15 if weighed else 0, 15, None if weighed else "Add a weight entry"))

    late = db.reminders.count_documents({"pet_id": pid, "is_completed": False, "due_date": {"$lt": f"{t}T00:00:00"}})
    parts.append(("No overdue reminders", 15 if late == 0 else 5, 15, None if late == 0 else f"{late} overdue reminder(s)"))

    meals = [m["_id"] for m in db.feeding_schedules.find({"pet_id": pid}, {"_id": 1})]
    if meals:
        fed = db.feeding_logs.count_documents({"schedule_id": {"$in": meals}, "date": t})
        points = round(15 * fed / len(meals))
        parts.append(("Meals given today", points, 15, None if fed == len(meals) else f"{fed} of {len(meals)} meals given"))
    else:
        parts.append(("Feeding schedule", 8, 15, "Add the pet's meals"))

    return [dict(label=label, points=points, max_points=mx, tip=tip) for label, points, mx, tip in parts]


def recent_activity(db: Database, pet: dict, limit: int = 6) -> List[dict]:
    pid = pet["_id"]
    items = []
    for v in db.vaccinations.find({"pet_id": pid}).sort("date_administered", -1).limit(limit):
        items.append(("VACCINATION", "💉", f"{v['vaccine_name']} vaccine", v["date_administered"]))
    for tr in db.treatments.find({"pet_id": pid}).sort("treatment_date", -1).limit(limit):
        if tr["kind"] == "VET_VISIT":
            items.append(("VET_VISIT", "🩺", f"Vet visit: {tr['diagnosis']}", tr["treatment_date"]))
        else:
            items.append(("MEDICATION", "💊", f"Medication: {tr.get('medication') or tr['diagnosis']}", tr["treatment_date"]))
    for w in db.weights.find({"pet_id": pid}).sort("recorded_date", -1).limit(limit):
        items.append(("WEIGHT", "⚖️", f"Weight recorded: {w['weight_kg']} kg", w["recorded_date"]))
    for h in db.habits.find({"pet_id": pid}).sort("activity_date", -1).limit(limit):
        items.append(("HABIT", "🐾", f"{h['activity'].title()}: {h['duration_minutes']} min", h["activity_date"]))
    for log in db.feeding_logs.find({"pet_id": pid}).sort("_id", -1).limit(2):
        items.append(("FEEDING", "🍖", f"Fed by {log['fed_by_name']}", log["date"]))
    items.sort(key=lambda i: i[3], reverse=True)
    return [dict(type=t, icon=icon, label=label, date=d) for t, icon, label, d in items[:limit]]


@router.get("/summary", response_model=PetSummaryOut)
def pet_summary(
    pet_id: int,
    day: Optional[date] = Query(default=None, alias="date"),
    user: dict = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    pet = get_pet_or_error(db, pet_id, user, allow_staff=True)
    today = day or date.today()
    parts = calculate_health_score(db, pet, today)
    upcoming = db.appointments.find_one(
        {"pet_id": pet_id, "appointment_date": {"$gte": today.isoformat()}, "status": {"$in": ["PENDING", "CONFIRMED"]}},
        sort=[("appointment_date", 1), ("appointment_time", 1)],
    )
    return {
        "health_score": sum(p["points"] for p in parts),
        "score_parts": parts,
        "recent_activity": recent_activity(db, pet),
        "next_appointment_date": upcoming["appointment_date"] if upcoming else None,
    }

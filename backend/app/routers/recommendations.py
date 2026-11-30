"""Care recommendations for one pet, worked out from its real records with simple rules.

This is not AI and not a diagnosis: every tip comes from a fixed rule (for example
"no vet visit in the last year"), so the same records always give the same tips.
"""

from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from pymongo.database import Database

from app.core.access import get_pet_or_error
from app.core.deps import get_current_user
from app.database import get_db
from app.schemas.common import CamelModel

router = APIRouter(prefix="/pets/{pet_id}", tags=["Pets"])

PRIORITY_ORDER = {"HIGH": 0, "MEDIUM": 1, "LOW": 2, "INFO": 3}
DISCLAIMER = "These tips are based on the records saved in PetWise. They are not a diagnosis; for medical concerns, consult a licensed veterinarian."

# weekly activity goals (minutes) used for the tips
WEEKLY_GOAL = {"dog": 210, "cat": 70}  # dog: ~30 min a day, cat: ~10 min of play a day
SENIOR_AGE = {"dog": 8, "cat": 10}


class Recommendation(CamelModel):
    priority: str  # HIGH / MEDIUM / LOW / INFO
    category: str  # Vaccinations, Vet visits, Weight, Activity, Feeding, Medication
    title: str
    detail: str
    action_label: Optional[str] = None
    action_path: Optional[str] = None  # page in the app that fixes it


class RecommendationsOut(CamelModel):
    pet_name: str
    recommendations: List[Recommendation]
    disclaimer: str


def build_recommendations(db: Database, pet: dict, today: date) -> List[dict]:
    pid, t = pet["_id"], today.isoformat()
    species = (pet.get("species") or "").strip().lower()
    name = pet["name"]
    age = pet.get("age")
    tips = []

    def add(priority, category, title, detail, action_label=None, page=None):
        tips.append(dict(priority=priority, category=category, title=title, detail=detail,
                         action_label=action_label,
                         action_path=(page if page.startswith("/") else f"/pets/{pid}/{page}") if page else None))

    # --- vaccinations ---
    vaccinations = list(db.vaccinations.find({"pet_id": pid}))
    soon = (today + timedelta(days=30)).isoformat()
    if not vaccinations:
        add("HIGH", "Vaccinations", "Add vaccination records",
            f"There are no vaccinations saved for {name}. Add them so PetWise can remind you before the next dose.",
            "Add vaccination", "medical")
    for v in vaccinations:
        due = v.get("next_due_date")
        if due and due < t:
            add("HIGH", "Vaccinations", f"{v['vaccine_name']} is overdue",
                f"The next dose was due on {due}. Book a vet visit to catch up.", "Book appointment", "/appointments")
        elif due and due <= soon:
            add("MEDIUM", "Vaccinations", f"{v['vaccine_name']} is due soon",
                f"The next dose is due on {due}.", "View vaccinations", "medical")

    # --- vet visits (seniors every 6 months, others every year) ---
    senior = age is not None and species in SENIOR_AGE and age >= SENIOR_AGE[species]
    months = 6 if senior else 12
    since = (today - timedelta(days=months * 30)).isoformat()
    visited = db.treatments.find_one({"pet_id": pid, "kind": "VET_VISIT", "treatment_date": {"$gte": since, "$lte": t}})
    upcoming = db.appointments.find_one({"pet_id": pid, "appointment_date": {"$gte": t}, "status": {"$in": ["PENDING", "CONFIRMED"]}})
    if not visited and not upcoming:
        reason = f"{name} is a senior {species}, so a checkup every 6 months is recommended." if senior \
            else "A yearly checkup helps find problems early."
        add("MEDIUM", "Vet visits", f"No vet visit in the last {months} months", reason, "Book appointment", "/appointments")

    # --- weight ---
    weights = list(db.weights.find({"pet_id": pid}).sort("recorded_date", -1).limit(2))
    if not weights or weights[0]["recorded_date"] < (today - timedelta(days=60)).isoformat():
        add("LOW", "Weight", "Record a new weight",
            f"There is no weight for {name} from the last 2 months. Regular weighing shows changes early.",
            "Add weight", "weight-habits")
    elif len(weights) == 2 and weights[1]["weight_kg"]:
        change = (weights[0]["weight_kg"] - weights[1]["weight_kg"]) / weights[1]["weight_kg"]
        if abs(change) >= 0.10:
            direction = "gained" if change > 0 else "lost"
            add("MEDIUM", "Weight", f"{name} {direction} {abs(change):.0%} since the last weighing",
                f"From {weights[1]['weight_kg']} kg to {weights[0]['weight_kg']} kg. A change of 10% or more is worth asking the vet about.",
                "Book appointment", "/appointments")

    # --- activity (last 7 days) ---
    if species in WEEKLY_GOAL:
        week_ago = (today - timedelta(days=6)).isoformat()
        minutes = sum(h["duration_minutes"] for h in db.habits.find({"pet_id": pid, "activity_date": {"$gte": week_ago, "$lte": t}}))
        goal = WEEKLY_GOAL[species]
        if minutes < goal:
            kind = "walks and play" if species == "dog" else "play time"
            add("LOW" if minutes else "MEDIUM", "Activity", f"More {kind} this week",
                f"{name} had {minutes} minutes of activity in the last 7 days; about {goal} minutes a week is a good goal for a {species}.",
                "Log activity", "weight-habits")

    # --- feeding ---
    if db.feeding_schedules.count_documents({"pet_id": pid}) == 0:
        add("LOW", "Feeding", "Set up a feeding schedule",
            f"Add {name}'s meals to get a daily checklist and see who fed {name} today.", "Add meals", "feeding")

    # --- recent medication ---
    month_ago = (today - timedelta(days=30)).isoformat()
    med = db.treatments.find_one({"pet_id": pid, "kind": "MEDICATION", "treatment_date": {"$gte": month_ago}},
                                 sort=[("treatment_date", -1)])
    if med:
        add("INFO", "Medication", f"Medication: {med.get('medication') or med['diagnosis']}",
            f"Started on {med['treatment_date']}. Follow the vet's instructions and finish the full course.",
            "View records", "vet-visits")

    if not tips:
        add("INFO", "Care", f"{name}'s care is up to date",
            "Vaccinations, checkups, weight, activity and feeding all look good. Keep it up!")

    tips.sort(key=lambda r: PRIORITY_ORDER[r["priority"]])
    return tips


@router.get("/recommendations", response_model=RecommendationsOut)
def pet_recommendations(
    pet_id: int,
    day: Optional[date] = Query(default=None, alias="date"),
    user: dict = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    pet = get_pet_or_error(db, pet_id, user, allow_staff=True)
    return {
        "pet_name": pet["name"],
        "recommendations": build_recommendations(db, pet, day or date.today()),
        "disclaimer": DISCLAIMER,
    }

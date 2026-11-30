"""Application settings (System page): read by everyone, changed by the administrator."""

from fastapi import APIRouter, Depends
from pydantic import Field
from pymongo.database import Database

from app.core.deps import require_roles
from app.database import get_db, now
from app.roles import Role
from app.schemas.common import CamelModel
from app.services.notify import log_activity
from app.services.system_settings import SYSTEM_ID, get_system_settings

router = APIRouter(tags=["System"])
admin_only = require_roles(Role.ADMIN)


class PublicSettings(CamelModel):
    """What the login / sign-up pages need before anyone is logged in."""

    app_name: str
    support_email: str
    maintenance_mode: bool
    registration_enabled: bool


class SystemSettings(PublicSettings):
    app_name: str = Field(min_length=1, max_length=60)
    support_email: str = Field(min_length=3, max_length=120)
    notifications_enabled: bool = True
    appointment_reminders: bool = True


@router.get("/system/settings", response_model=PublicSettings)
def public_settings(db: Database = Depends(get_db)):
    return get_system_settings(db)


@router.get("/admin/settings", response_model=SystemSettings)
def admin_settings(db: Database = Depends(get_db), _: dict = Depends(admin_only)):
    return get_system_settings(db)


@router.put("/admin/settings", response_model=SystemSettings)
def update_admin_settings(data: SystemSettings, db: Database = Depends(get_db), admin: dict = Depends(admin_only)):
    before = get_system_settings(db)
    values = data.model_dump()
    db.settings.update_one({"_id": SYSTEM_ID}, {"$set": {**values, "updated_at": now()}}, upsert=True)
    changed = [key for key, value in values.items() if before.get(key) != value]
    log_activity(db, admin, "System Settings Updated", ", ".join(changed) or "no changes")
    return values

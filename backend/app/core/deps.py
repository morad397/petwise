from typing import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from app.core.security import decode_access_token
from app.database import get_db
from app.roles import Role
from app.services.system_settings import MAINTENANCE_MESSAGE, get_system_settings

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Database = Depends(get_db),
) -> dict:
    """Reads the 'Authorization: Bearer <token>' header and loads the user from MongoDB."""
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise unauthorized

    user = db.users.find_one({"_id": user_id})
    if user is None or user.get("status") != "ACTIVE":
        raise unauthorized
    # maintenance mode: only administrators can keep using the app
    if user["role"] != Role.ADMIN.value and get_system_settings(db)["maintenance_mode"]:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, MAINTENANCE_MESSAGE)
    return user


def require_roles(*roles: Role) -> Callable[..., dict]:
    """Dependency factory: only lets users with one of the given roles through."""
    allowed = {r.value for r in roles}

    def checker(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to do this",
            )
        return user

    return checker

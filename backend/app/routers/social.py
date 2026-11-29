"""Community extras: 24-hour stories, groups, and following other pet owners."""

from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field, model_validator
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.deps import get_current_user
from app.database import get_db, new_document, now, to_out
from app.roles import Role
from app.schemas.common import CamelModel
from app.services.notify import notify

router = APIRouter(tags=["Community"])

STORY_HOURS = 24
MAX_MEDIA_CHARS = 8 * 1024 * 1024


def _avatars(db: Database, user_ids) -> dict:
    return {
        u["_id"]: u.get("avatar_url")
        for u in db.users.find({"_id": {"$in": list(user_ids)}}, {"avatar_url": 1})
        if u.get("avatar_url")
    }


# ---------------- stories ----------------

class StoryIn(CamelModel):
    media_url: str = Field(min_length=1, max_length=MAX_MEDIA_CHARS)
    media_type: str = Field(default="image", pattern="^(image|video)$")
    caption: Optional[str] = Field(default=None, max_length=200)


class StoryOut(CamelModel):
    id: int
    user_id: int
    author_name: str
    author_avatar: Optional[str] = None
    media_url: str
    media_type: str
    caption: Optional[str] = None
    viewed_by_me: bool = False
    view_count: int = 0
    created_at: datetime
    expires_at: datetime


@router.get("/stories", response_model=List[StoryOut])
def list_stories(user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    """Stories from the last 24 hours, unseen ones first."""
    stories = list(db.stories.find({"expires_at": {"$gt": now()}}).sort("_id", -1).limit(50))
    avatars = _avatars(db, {s["user_id"] for s in stories})
    result = []
    for story in stories:
        out = to_out(story)
        viewed = story.get("viewed_by", [])
        out.pop("viewed_by", None)
        out.update(viewed_by_me=user["_id"] in viewed, view_count=len(viewed), author_avatar=avatars.get(story["user_id"]))
        result.append(out)
    result.sort(key=lambda s: s["viewed_by_me"])  # stable: keeps newest first inside each group
    return result


@router.post("/stories", response_model=StoryOut, status_code=status.HTTP_201_CREATED)
def add_story(data: StoryIn, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    story = new_document(
        db, "stories", user_id=user["_id"], author_name=user["full_name"],
        expires_at=now() + timedelta(hours=STORY_HOURS), viewed_by=[], **data.model_dump(),
    )
    db.stories.insert_one(story)
    out = to_out(story)
    out.pop("viewed_by", None)
    return {**out, "author_avatar": user.get("avatar_url")}


@router.post("/stories/{story_id}/view", status_code=status.HTTP_204_NO_CONTENT)
def view_story(story_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    result = db.stories.update_one({"_id": story_id}, {"$addToSet": {"viewed_by": user["_id"]}})
    if result.matched_count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Story not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/stories/{story_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_story(story_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    story = db.stories.find_one({"_id": story_id})
    if story is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Story not found")
    if story["user_id"] != user["_id"] and user["role"] != Role.ADMIN.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only delete your own story")
    db.stories.delete_one({"_id": story_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------- groups ----------------

class GroupIn(CamelModel):
    name: str = Field(min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    image_url: Optional[str] = Field(default=None, max_length=2000)


class GroupOut(CamelModel):
    id: int
    name: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    member_count: int = 0
    is_member: bool = False


def _group_out(group: dict, user: dict) -> dict:
    members = group.get("member_ids", [])
    out = to_out(group)
    out.pop("member_ids", None)
    return {**out, "member_count": len(members), "is_member": user["_id"] in members}


@router.get("/groups", response_model=List[GroupOut])
def list_groups(user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    return [_group_out(g, user) for g in db.groups.find().sort("_id", 1)]


@router.post("/groups", response_model=GroupOut, status_code=status.HTTP_201_CREATED)
def create_group(data: GroupIn, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    if user["role"] != Role.ADMIN.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only an administrator can create groups")
    group = new_document(db, "groups", member_ids=[], **data.model_dump())
    db.groups.insert_one(group)
    return _group_out(group, user)


def _set_membership(db: Database, group_id: int, user: dict, join: bool) -> dict:
    op = "$addToSet" if join else "$pull"
    result = db.groups.update_one({"_id": group_id}, {op: {"member_ids": user["_id"]}})
    if result.matched_count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Group not found")
    return _group_out(db.groups.find_one({"_id": group_id}), user)


@router.post("/groups/{group_id}/join", response_model=GroupOut)
def join_group(group_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    return _set_membership(db, group_id, user, join=True)


@router.post("/groups/{group_id}/leave", response_model=GroupOut)
def leave_group(group_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    return _set_membership(db, group_id, user, join=False)


# ---------------- following ----------------

class FriendOut(CamelModel):
    id: int
    full_name: str
    avatar_url: Optional[str] = None
    bio: Optional[str] = None
    pet_names: List[str] = []
    is_following: bool = False


def following_ids(db: Database, user_id: int) -> List[int]:
    return [f["following_id"] for f in db.follows.find({"follower_id": user_id}, {"following_id": 1})]


def _friend_out(db: Database, u: dict, followed: set) -> dict:
    pets = [p["name"] for p in db.pets.find({"owner_id": u["_id"]}, {"name": 1}).limit(3)]
    return {"id": u["_id"], "full_name": u["full_name"], "avatar_url": u.get("avatar_url"), "bio": u.get("bio"),
            "pet_names": pets, "is_following": u["_id"] in followed}


@router.get("/community/suggested-friends", response_model=List[FriendOut])
def suggested_friends(user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    """Other active pet owners you don't follow yet; people who post come first."""
    followed = set(following_ids(db, user["_id"]))
    candidates = list(db.users.find({
        "role": Role.PET_OWNER.value, "status": "ACTIVE", "_id": {"$nin": [user["_id"], *followed]},
    }).limit(30))
    post_counts = {}
    for p in db.posts.find({"author_id": {"$in": [c["_id"] for c in candidates]}}, {"author_id": 1}):
        post_counts[p["author_id"]] = post_counts.get(p["author_id"], 0) + 1
    candidates.sort(key=lambda c: -post_counts.get(c["_id"], 0))
    return [_friend_out(db, c, followed) for c in candidates[:5]]


@router.get("/community/following", response_model=List[FriendOut])
def my_following(user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    followed = set(following_ids(db, user["_id"]))
    return [_friend_out(db, u, followed) for u in db.users.find({"_id": {"$in": list(followed)}})]


@router.post("/users/{user_id}/follow", status_code=status.HTTP_204_NO_CONTENT)
def follow(user_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    if user_id == user["_id"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot follow yourself")
    if db.users.find_one({"_id": user_id, "status": "ACTIVE"}) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    try:
        db.follows.insert_one(new_document(db, "follows", follower_id=user["_id"], following_id=user_id))
        notify(db, user_id, type="NEW_FOLLOWER", title=f"{user['full_name']} started following you", link="/community")
    except DuplicateKeyError:
        pass  # already following
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/users/{user_id}/follow", status_code=status.HTTP_204_NO_CONTENT)
def unfollow(user_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    db.follows.delete_many({"follower_id": user["_id"], "following_id": user_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)

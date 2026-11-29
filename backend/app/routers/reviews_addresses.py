"""Product reviews (Review) and saved shipping addresses (Address) from the Shop class diagram."""

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field
from pymongo.database import Database

from app.core.deps import get_current_user
from app.database import get_db, new_document, now, to_out
from app.roles import Role
from app.schemas.common import CamelModel
from app.schemas.shop import AddressIn

router = APIRouter(tags=["Shop"])


# ---------------- reviews ----------------

class ReviewIn(CamelModel):
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class ReviewOut(CamelModel):
    id: int
    product_id: int
    user_id: int
    user_name: str
    rating: int
    comment: Optional[str] = None
    verified_purchase: bool = False
    created_at: datetime
    updated_at: datetime


def rating_summary(db: Database, product_ids) -> dict:
    """{product_id: (average, count)} for the given products."""
    totals = {}
    for review in db.reviews.find({"product_id": {"$in": list(product_ids)}}, {"product_id": 1, "rating": 1}):
        total, count = totals.get(review["product_id"], (0, 0))
        totals[review["product_id"]] = (total + review["rating"], count + 1)
    return {pid: (round(total / count, 1), count) for pid, (total, count) in totals.items()}


def _bought(db: Database, user_id: int, product_id: int) -> bool:
    return db.orders.find_one(
        {"user_id": user_id, "status": {"$ne": "CANCELLED"}, "items.product_id": product_id}
    ) is not None


@router.get("/products/{product_id}/reviews", response_model=List[ReviewOut])
def list_reviews(product_id: int, db: Database = Depends(get_db)):
    return [to_out(r) for r in db.reviews.find({"product_id": product_id}).sort("_id", -1)]


@router.post("/products/{product_id}/reviews", response_model=ReviewOut)
def write_review(
    product_id: int, data: ReviewIn, user: dict = Depends(get_current_user), db: Database = Depends(get_db)
):
    """One review per user and product: writing again updates it (Review.create / update)."""
    if db.products.find_one({"_id": product_id}) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    comment = (data.comment or "").strip() or None
    existing = db.reviews.find_one({"product_id": product_id, "user_id": user["_id"]})
    if existing:
        db.reviews.update_one(
            {"_id": existing["_id"]}, {"$set": {"rating": data.rating, "comment": comment, "updated_at": now()}}
        )
        return to_out(db.reviews.find_one({"_id": existing["_id"]}))
    review = new_document(
        db, "reviews", product_id=product_id, user_id=user["_id"], user_name=user["full_name"],
        rating=data.rating, comment=comment, verified_purchase=_bought(db, user["_id"], product_id),
    )
    db.reviews.insert_one(review)
    return to_out(review)


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_review(review_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    review = db.reviews.find_one({"_id": review_id})
    if review is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    if review["user_id"] != user["_id"] and user["role"] != Role.ADMIN.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only delete your own review")
    db.reviews.delete_one({"_id": review_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------- saved addresses ----------------

class SavedAddressIn(AddressIn):
    is_default: bool = False


class SavedAddressOut(SavedAddressIn):
    id: int


def _make_default(db: Database, user_id: int, address_id: int) -> None:
    db.addresses.update_many({"user_id": user_id, "_id": {"$ne": address_id}}, {"$set": {"is_default": False}})
    db.addresses.update_one({"_id": address_id}, {"$set": {"is_default": True}})


@router.get("/addresses", response_model=List[SavedAddressOut])
def my_addresses(user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    return [to_out(a) for a in db.addresses.find({"user_id": user["_id"]}).sort([("is_default", -1), ("_id", 1)])]


@router.post("/addresses", response_model=SavedAddressOut, status_code=status.HTTP_201_CREATED)
def add_address(data: SavedAddressIn, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    if db.addresses.count_documents({"user_id": user["_id"]}) >= 10:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can save up to 10 addresses")
    first = db.addresses.count_documents({"user_id": user["_id"]}) == 0
    address = new_document(db, "addresses", user_id=user["_id"], **data.model_dump())
    db.addresses.insert_one(address)
    if first or data.is_default:
        _make_default(db, user["_id"], address["_id"])
    return to_out(db.addresses.find_one({"_id": address["_id"]}))


def _own_address(db: Database, address_id: int, user: dict) -> dict:
    address = db.addresses.find_one({"_id": address_id, "user_id": user["_id"]})
    if address is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Address not found")
    return address


@router.put("/addresses/{address_id}", response_model=SavedAddressOut)
def update_address(
    address_id: int, data: SavedAddressIn, user: dict = Depends(get_current_user), db: Database = Depends(get_db)
):
    _own_address(db, address_id, user)
    db.addresses.update_one({"_id": address_id}, {"$set": {**data.model_dump(), "updated_at": now()}})
    if data.is_default:
        _make_default(db, user["_id"], address_id)
    return to_out(db.addresses.find_one({"_id": address_id}))


@router.delete("/addresses/{address_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_address(address_id: int, user: dict = Depends(get_current_user), db: Database = Depends(get_db)):
    address = _own_address(db, address_id, user)
    db.addresses.delete_one({"_id": address_id})
    if address.get("is_default"):  # another address becomes the default
        nxt = db.addresses.find_one({"user_id": user["_id"]}, sort=[("_id", 1)])
        if nxt:
            _make_default(db, user["_id"], nxt["_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)

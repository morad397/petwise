"""Community extras: stories (24 h), groups, following and the following feed."""

from datetime import timedelta

from app.database import now
from tests.conftest import auth_headers

IMG = "data:image/png;base64,AAAA"


def test_stories_expire_and_track_views(client, db):
    alice = auth_headers(client, email="alice@test.com")
    bob = auth_headers(client, email="bob@test.com")
    story = client.post("/api/stories", headers=alice, json={"mediaUrl": IMG, "caption": "Walk"}).json()
    assert story["authorName"] == "Test User"

    seen = client.get("/api/stories", headers=bob).json()
    assert len(seen) == 1 and seen[0]["viewedByMe"] is False
    assert client.post(f"/api/stories/{story['id']}/view", headers=bob).status_code == 204
    assert client.get("/api/stories", headers=bob).json()[0]["viewedByMe"] is True

    # older than 24 hours -> gone
    db.stories.update_one({"_id": story["id"]}, {"$set": {"expires_at": now() - timedelta(minutes=1)}})
    assert client.get("/api/stories", headers=bob).json() == []

    assert client.post("/api/stories", headers=alice, json={"mediaUrl": IMG, "mediaType": "audio"}).status_code == 422


def test_only_author_or_admin_deletes_story(client, admin_headers):
    alice = auth_headers(client, email="alice@test.com")
    bob = auth_headers(client, email="bob@test.com")
    sid = client.post("/api/stories", headers=alice, json={"mediaUrl": IMG}).json()["id"]
    assert client.delete(f"/api/stories/{sid}", headers=bob).status_code == 403
    assert client.delete(f"/api/stories/{sid}", headers=admin_headers).status_code == 204


def test_groups_join_leave_and_admin_create(client, db, admin_headers):
    from app.seed import seed

    seed(db)
    user = auth_headers(client)
    groups = client.get("/api/groups", headers=user).json()
    assert len(groups) == 4 and groups[0]["memberCount"] == 0
    gid = groups[0]["id"]
    joined = client.post(f"/api/groups/{gid}/join", headers=user).json()
    assert joined["isMember"] is True and joined["memberCount"] == 1
    client.post(f"/api/groups/{gid}/join", headers=user)  # joining twice keeps one membership
    assert client.get("/api/groups", headers=user).json()[0]["memberCount"] == 1
    assert client.post(f"/api/groups/{gid}/leave", headers=user).json()["isMember"] is False

    assert client.post("/api/groups", headers=user, json={"name": "X"}).status_code == 403
    assert client.post("/api/groups", headers=admin_headers, json={"name": "Parrots"}).status_code == 201


def test_follow_suggestions_feed_and_notification(client, db):
    alice = auth_headers(client, email="alice@test.com")
    bob = auth_headers(client, email="bob@test.com")
    carol = auth_headers(client, email="carol@test.com")
    bob_id = db.users.find_one({"email": "bob@test.com"})["_id"]
    client.post("/api/posts", headers=bob, json={"content": "Bob's post"})
    client.post("/api/posts", headers=carol, json={"content": "Carol's post"})

    suggestions = client.get("/api/community/suggested-friends", headers=alice).json()
    assert {s["id"] for s in suggestions} == {bob_id, db.users.find_one({"email": "carol@test.com"})["_id"]}

    assert client.post(f"/api/users/{bob_id}/follow", headers=alice).status_code == 204
    client.post(f"/api/users/{bob_id}/follow", headers=alice)  # twice is fine
    assert db.follows.count_documents({}) == 1
    assert bob_id not in {s["id"] for s in client.get("/api/community/suggested-friends", headers=alice).json()}
    assert [f["id"] for f in client.get("/api/community/following", headers=alice).json()] == [bob_id]

    feed = client.get("/api/posts?following=true", headers=alice).json()
    assert [p["content"] for p in feed] == ["Bob's post"]  # not Carol's

    assert client.get("/api/notifications", headers=bob).json()["items"][0]["type"] == "NEW_FOLLOWER"
    alice_id = db.users.find_one({"email": "alice@test.com"})["_id"]
    assert client.post(f"/api/users/{alice_id}/follow", headers=alice).status_code == 400  # not yourself

    client.delete(f"/api/users/{bob_id}/follow", headers=alice)
    assert client.get("/api/community/following", headers=alice).json() == []

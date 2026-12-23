"""In-app notifications (PRD 4.9)."""

from app.models import Notification


def add_notes(db, user, count: int) -> list[int]:
    ids = []
    for i in range(count):
        note = Notification(user_id=user.id, type="TEST", title=f"Title {i}", message=f"Message {i}")
        db.add(note)
        db.flush()
        ids.append(note.id)
    db.commit()
    return ids


def test_list_newest_first_and_unread_filter(client, db, make_user, login) -> None:
    user = make_user()
    headers = login(user)
    ids = add_notes(db, user, 3)

    page = client.get("/api/notifications", headers=headers).json()
    assert [n["id"] for n in page["items"]] == list(reversed(ids))
    assert page["items"][0]["created_at"].endswith("+07:00")

    client.patch(f"/api/notifications/{ids[0]}/read", headers=headers)
    unread = client.get("/api/notifications?unread=true", headers=headers).json()
    assert [n["id"] for n in unread["items"]] == [ids[2], ids[1]]


def test_unread_count_and_read_all(client, db, make_user, login) -> None:
    user = make_user()
    headers = login(user)
    ids = add_notes(db, user, 4)
    assert client.get("/api/notifications/unread-count", headers=headers).json() == {"unread": 4}

    r = client.patch(f"/api/notifications/{ids[1]}/read", headers=headers)
    assert r.status_code == 200 and r.json()["is_read"] is True
    assert client.get("/api/notifications/unread-count", headers=headers).json() == {"unread": 3}

    assert client.patch("/api/notifications/read-all", headers=headers).json() == {"unread": 0}
    assert client.get("/api/notifications/unread-count", headers=headers).json() == {"unread": 0}


def test_cannot_see_or_read_someone_elses(client, db, make_user, login) -> None:
    owner_of_note = make_user()
    [note_id] = add_notes(db, owner_of_note, 1)
    other = login(make_user())

    assert client.get("/api/notifications", headers=other).json()["total"] == 0
    assert client.patch(f"/api/notifications/{note_id}/read", headers=other).status_code == 404
    client.patch("/api/notifications/read-all", headers=other)
    db.expire_all()
    assert db.get(Notification, note_id).is_read is False  # untouched


def test_needs_login(client) -> None:
    assert client.get("/api/notifications").status_code == 401
    assert client.get("/api/notifications/unread-count").status_code == 401


def test_order_events_arrive_as_notifications(client, setup) -> None:
    """End to end: the booking from `setup` notifies the shop; the shop sees it in its list."""
    from tests.helpers import book

    order_id = book(setup, client).json()["id"]
    items = client.get("/api/notifications", headers=setup["owner"]).json()["items"]
    assert items[0]["type"] == "NEW_ORDER" and items[0]["order_id"] == order_id

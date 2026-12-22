"""HTTP API: internal-key auth, validation, room lifecycle and error mapping (LiveKit is faked)."""

import pytest
from fastapi.testclient import TestClient

from app.livekit_rooms import RoomError
from app.main import app, room_manager

KEY = {"X-Internal-Key": "i" * 40}


class FakeRoom:
    def __init__(self, name):
        self.name, self.sid, self.empty_timeout, self.max_participants = name, "RM_fake", 300, 6


class FakeRooms:
    def __init__(self):
        self.created, self.closed, self.fail = [], [], False

    async def ensure_room(self, interview_id):
        if self.fail:
            raise RoomError("LiveKit server unreachable")
        self.created.append(interview_id)
        return FakeRoom(f"interview-{interview_id}")

    async def close_room(self, interview_id):
        self.closed.append(interview_id)
        return len(self.closed) == 1  # second close: already gone

    async def ping(self):
        return 0


@pytest.fixture
def fake(settings):
    rooms = FakeRooms()
    app.dependency_overrides[room_manager] = lambda: rooms
    yield rooms
    app.dependency_overrides.clear()


@pytest.fixture
def client(fake):
    with TestClient(app) as c:
        yield c


def test_health_is_public(client):
    assert client.get("/health").json() == {"status": "ok"}


@pytest.mark.parametrize("headers", [{}, {"X-Internal-Key": "wrong"}, {"X-Internal-Key": "i" * 39}])
@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/api/interview/create-room", {"interview_id": "intv_12345"}),
        ("post", "/api/interview/generate-token", {"interview_id": "intv_12345", "role": "candidate", "name": "A"}),
        ("post", "/api/interview/close-room", {"interview_id": "intv_12345"}),
        ("get", "/api/interview/room/intv_12345", None),
        ("get", "/health/livekit", None),
    ],
)
def test_api_requires_internal_key(client, fake, headers, method, path, body):
    r = getattr(client, method)(path, headers=headers, **({"json": body} if body else {}))
    assert r.status_code == 401
    assert fake.created == [] and fake.closed == []


def test_create_room(client, fake):
    r = client.post("/api/interview/create-room", headers=KEY, json={"interview_id": "intv_12345"})
    assert r.status_code == 200
    assert r.json()["room"] == "interview-intv_12345"
    assert fake.created == ["intv_12345"]


def test_generate_token_creates_room_first(client, fake):
    r = client.post("/api/interview/generate-token", headers=KEY, json={"interview_id": "intv_12345", "role": "candidate", "name": "Asha"})
    assert r.status_code == 200
    d = r.json()
    assert d["url"] == "ws://localhost:7880" and d["room"] == "interview-intv_12345"
    assert d["identity"] == "candidate-intv_12345" and d["token"].count(".") == 2
    assert fake.created == ["intv_12345"]


@pytest.mark.parametrize(
    "body",
    [
        {"interview_id": "../x", "role": "candidate", "name": "A"},
        {"interview_id": "intv_12345", "role": "admin", "name": "A"},
        {"interview_id": "intv_12345", "role": "candidate", "name": ""},
        {"interview_id": "intv_12345", "role": "candidate", "name": "x" * 81},
    ],
)
def test_generate_token_validates_input(client, fake, body):
    assert client.post("/api/interview/generate-token", headers=KEY, json=body).status_code == 422
    assert fake.created == []


def test_close_room_is_idempotent(client, fake):
    first = client.post("/api/interview/close-room", headers=KEY, json={"interview_id": "intv_12345"}).json()
    second = client.post("/api/interview/close-room", headers=KEY, json={"interview_id": "intv_12345"}).json()
    assert first == {"room": "interview-intv_12345", "closed": True}
    assert second["closed"] is False


def test_livekit_failure_maps_to_502(client, fake):
    fake.fail = True
    r = client.post("/api/interview/generate-token", headers=KEY, json={"interview_id": "intv_12345", "role": "candidate", "name": "A"})
    assert r.status_code == 502 and "LiveKit" in r.json()["detail"]
    assert "token" not in r.json()


def test_secret_not_in_responses(client, settings):
    r = client.post("/api/interview/generate-token", headers=KEY, json={"interview_id": "intv_12345", "role": "observer", "name": "HR"})
    assert settings.livekit_api_secret.get_secret_value() not in r.text

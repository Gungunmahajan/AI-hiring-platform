"""Access tokens: scoped to one room, short-lived, least privilege per role."""

from datetime import UTC, datetime

import jwt
import pytest

from app.livekit_rooms import Role, issue_token, room_name


def decode(settings, token):
    return jwt.decode(token, settings.livekit_api_secret.get_secret_value(), algorithms=["HS256"], options={"verify_aud": False})


def test_room_name_is_per_interview(settings):
    assert room_name(settings, "abcDEF123") == "interview-abcDEF123"


@pytest.mark.parametrize("bad", ["", "short", "has space!!", "../../etc", "x" * 65, "a/b/c/d/e"])
def test_room_name_rejects_bad_ids(settings, bad):
    with pytest.raises(ValueError):
        room_name(settings, bad)


def test_candidate_token(settings):
    t = issue_token(settings, "intv_12345", Role.candidate, "Asha Verma")
    c = decode(settings, t.token)
    v = c["video"]
    assert c["iss"] == settings.livekit_api_key
    assert c["sub"] == "candidate-intv_12345" == t.identity
    assert c["name"] == "Asha Verma"
    assert v["room"] == "interview-intv_12345" and v["roomJoin"] is True
    assert v["canPublish"] is True and sorted(v["canPublishSources"]) == ["camera", "microphone"]
    assert v["canPublishData"] is False
    assert not v.get("hidden")
    assert not v.get("roomAdmin") and not v.get("roomCreate") and not v.get("roomList")
    assert c["attributes"] == {"role": "candidate", "interview_id": "intv_12345"}
    lifetime = c["exp"] - c["nbf"]
    assert lifetime == settings.token_ttl_seconds <= 3600
    assert t.expires_at > datetime.now(UTC)


def test_observer_token_is_hidden_and_cannot_publish(settings):
    t = issue_token(settings, "intv_12345", Role.observer, "Hiring team")
    v = decode(settings, t.token)["video"]
    assert t.identity.startswith("observer-")
    assert v["hidden"] is True and v["canPublish"] is False and v["canSubscribe"] is True
    assert v["room"] == "interview-intv_12345"


def test_observers_get_distinct_identities(settings):
    a = issue_token(settings, "intv_12345", Role.observer, "HR")
    b = issue_token(settings, "intv_12345", Role.observer, "HR")
    assert a.identity != b.identity


def test_token_signed_with_server_secret_only(settings):
    t = issue_token(settings, "intv_12345", Role.candidate, "A")
    with pytest.raises(jwt.InvalidSignatureError):
        jwt.decode(t.token, "some-other-secret-value-1234567890", algorithms=["HS256"])

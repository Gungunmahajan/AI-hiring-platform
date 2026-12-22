"""Scheduling, booking, join links, email and reminders — against a real SQLite DB and a real local SMTP server."""

from __future__ import annotations

import base64
import email
import socket
from datetime import UTC, datetime, timedelta
from email import policy

import pytest
from aiosmtpd.controller import Controller
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

KEY = "i" * 40
H = {"X-Internal-Key": KEY}
RESUME_TEXT = "Jane Doe. Python developer with 3 years of FastAPI, SQL, pandas and machine learning project experience."


class Sink:
    """Collects every message the SMTP server receives; can be switched to refuse delivery."""

    def __init__(self):
        self.messages: list[email.message.EmailMessage] = []
        self.refuse = False

    async def handle_DATA(self, server, session, envelope):
        if self.refuse:
            return "451 Temporary failure"
        self.messages.append(email.message_from_bytes(envelope.content, policy=policy.default))
        return "250 OK"

    def subjects(self):
        return [m["Subject"] for m in self.messages]

    def body(self, i=-1):
        return self.messages[i].get_body(("plain",)).get_content()


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def smtp():
    sink = Sink()
    ctl = Controller(sink, hostname="127.0.0.1", port=_free_port())
    ctl.start()
    yield sink, ctl.port
    ctl.stop()


@pytest.fixture
def env(tmp_path, monkeypatch, smtp):
    sink, port = smtp
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    monkeypatch.setenv("RESUME_STORAGE_DIR", str(tmp_path / "resumes"))
    monkeypatch.setenv("EMAIL_BACKEND", "smtp")
    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("SMTP_PORT", str(port))
    monkeypatch.setenv("SMTP_SECURITY", "none")
    monkeypatch.setenv("SMTP_TIMEOUT_SECONDS", "5")
    monkeypatch.setenv("PUBLIC_APP_URL", "http://app.test")
    from app.config import get_settings
    from app.db import Base, get_engine, reset_engine_cache
    from app import models  # noqa: F401

    get_settings.cache_clear()
    reset_engine_cache()
    Base.metadata.create_all(get_engine())
    yield sink
    get_engine().dispose()
    reset_engine_cache()
    get_settings.cache_clear()


@pytest.fixture
def db(env):
    from app.db import _session_factory

    s = _session_factory()()
    yield s
    s.close()


@pytest.fixture
def client(env):
    from app.main import app

    with TestClient(app) as c:
        yield c


def day_start(days_ahead: int = 2) -> datetime:
    d = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=days_ahead)
    return d


def add_window(client, start: datetime, hours: int = 3, slot: int = 30, job_id=None):
    """Opens `hours` of availability starting at `start` (UTC) via the admin API (one custom date, UTC rules)."""
    end = start + timedelta(hours=hours)
    end_hhmm = f"{end:%H:%M}" if end.date() == start.date() else "23:59"
    body = {
        "job": None, "title": "test", "timezone": "UTC", "duration_minutes": slot,
        "rules": [{"kind": "date", "date": start.date().isoformat(), "start": f"{start:%H:%M}", "end": end_hhmm}],
    }
    r = client.post("/api/admin/availability", headers=H, json=body)
    assert r.status_code == 201, r.text
    return r.json()


JOB = {
    "id": "python-developer", "title": "Python Developer", "summary": "Build APIs with FastAPI.",
    "responsibilities": ["Design REST APIs"], "required_skills": ["Python", "SQL"], "preferred_skills": ["Docker"],
}


def book(client, at: datetime, email_addr="jane@example.com", resume=True, job=JOB, **extra):
    body = {"job": job, "name": "Jane Doe", "email": email_addr, "phone": "+91 98765 43210",
            "starts_at": at.isoformat(), "timezone": "Asia/Kolkata", **extra}
    if resume:
        body["resume"] = {"filename": "jane.pdf", "content_base64": base64.b64encode(b"%PDF-1.4 fake").decode(), "text": RESUME_TEXT}
    return client.post("/api/scheduling/bookings", headers=H, json=body)


def link_of(sink: Sink, i=-1) -> tuple[str, str]:
    for line in sink.body(i).splitlines():
        if line.startswith("http://app.test/interview/join/"):
            iid, tok = line.removeprefix("http://app.test/interview/join/").split("/")
            return iid, tok
    raise AssertionError("no join link in email")


# ---------------------------------------------------------------- phase 1: slots + booking


def test_requires_internal_key(client):
    assert client.get("/api/scheduling/available-slots").status_code == 401


def test_only_recruiter_approved_slots(client):
    assert client.get("/api/scheduling/available-slots", headers=H).json()["slots"] == []
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start, hours=2, slot=30)
    slots = client.get("/api/scheduling/available-slots", headers=H, params={"job_id": "python-developer"}).json()
    assert [s["starts_at"] for s in slots["slots"]] == [(start + timedelta(minutes=30 * i)).isoformat().replace("+00:00", "Z") for i in range(4)]
    assert slots["duration_minutes"] == 30


def test_booking_saves_everything_and_emails(client, env, db):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    r = book(client, start)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["status"] == "confirmed" and b["interview_status"] == "scheduled"
    assert b["starts_at"] == start.isoformat().replace("+00:00", "Z") and b["duration_minutes"] == 30
    assert b["timezone"] == "Asia/Kolkata" and b["job_title"] == "Python Developer" and b["has_resume"]
    assert b["email_status"] == "sent"
    assert sorted(r["offset_minutes"] for r in b["reminders"]) == [30, 1440]
    assert all(r["status"] == "scheduled" for r in b["reminders"])

    # Email: subject, content, unique link, calendar attachment
    assert env.subjects() == ["Your AI Interview (Round 1 - Skill Showcase) Has Been Scheduled"]
    text = env.body()
    assert text.count("Hi Jane") == 1  # greeting appears once
    for s in ("Jane", "Python Developer", "30 minutes", b["interview_id"], "Before you join", "support@example.com"):
        assert s in text
    iid, tok = link_of(env)
    assert iid == b["interview_id"] and len(tok) >= 40
    assert any(p.get_filename() == "interview.ics" for p in env.messages[-1].iter_attachments())

    # Stored JD version, resume file, and the token only as a hash
    from app.models import Candidate, Interview, InterviewToken

    iv = db.get(Interview, iid)
    assert iv.job_description.required_skills == ["Python", "SQL"]
    cand = db.get(Candidate, iv.candidate_id)
    assert cand.resume_text == RESUME_TEXT and cand.phone == "+91 98765 43210"
    tokens = db.query(InterviewToken).all()
    assert len(tokens) == 1 and tok not in (tokens[0].token_hash, tokens[0].nonce)

    # The slot is gone
    slots = client.get("/api/scheduling/available-slots", headers=H).json()["slots"]
    assert b["starts_at"] not in [s["starts_at"] for s in slots]


def test_double_booking_refused(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    assert book(client, start).status_code == 201
    r = book(client, start, email_addr="other@example.com")
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"


def test_same_candidate_same_job_once(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    assert book(client, start).status_code == 201
    r = book(client, start + timedelta(minutes=30))
    assert r.status_code == 409 and r.json()["code"] == "already_booked"


def test_database_rejects_double_booking_even_if_app_check_is_bypassed(client, db):
    """Simulates two requests that both passed the app check: the partial unique index stops the second."""
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    assert book(client, start).status_code == 201
    from app.models import Interview, InterviewBooking

    first = db.query(InterviewBooking).one()
    iv = Interview(id="raceRACE1234", candidate_id=first.candidate_id, job_id=first.job_id, job_description_id=first.interview.job_description_id)
    db.add(iv)
    db.flush()
    db.add(InterviewBooking(interview_id=iv.id, candidate_id=first.candidate_id, job_id=first.job_id,
                            availability_id=first.availability_id, starts_at=first.starts_at, ends_at=first.ends_at,
                            duration_minutes=30, candidate_timezone="UTC"))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()


@pytest.mark.parametrize("delta,code", [(timedelta(minutes=10), "invalid_slot"), (timedelta(hours=5), "invalid_slot")])
def test_unpublished_times_refused(client, delta, code):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    r = book(client, start + delta)  # off the grid / outside the window
    assert r.status_code == 400 and r.json()["code"] == code


def test_too_soon_refused(client):
    soon = datetime.now(UTC).replace(second=0, microsecond=0) + timedelta(minutes=30)
    add_window(client, soon, hours=1)
    r = book(client, soon)
    assert r.status_code == 400 and r.json()["code"] == "invalid_slot"


def test_resume_required_for_new_candidate_but_not_returning(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start, job_id=None)
    r = book(client, start, resume=False)
    assert r.status_code == 400 and r.json()["code"] == "resume_required"
    assert book(client, start).status_code == 201
    other_job = {**JOB, "id": "data-analyst", "title": "Data Analyst"}
    assert book(client, start + timedelta(minutes=30), resume=False, job=other_job).status_code == 201


def test_bad_inputs(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    assert book(client, start, timezone="Mars/Olympus").json()["code"] == "invalid_timezone"
    assert book(client, start, phone="call me").json()["code"] == "invalid_phone"
    assert book(client, start, email_addr="not-an-email").status_code == 422
    naive = client.post("/api/scheduling/bookings", headers=H, json={"job": JOB, "name": "Jane", "email": "j@example.com", "starts_at": "2026-12-08T10:00:00", "timezone": "UTC"})
    assert naive.status_code == 422


# ---------------------------------------------------------------- phase 3: email failure


def test_email_failure_keeps_booking_and_retries(client, env, db):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    env.refuse = True
    r = book(client, start)
    assert r.status_code == 201 and r.json()["email_status"] == "retrying"
    assert env.messages == []

    from app.config import get_settings
    from app.models import InterviewBooking
    from app.notifications import dispatch_due

    env.refuse = False
    b = db.query(InterviewBooking).one()
    dispatch_due(db, get_settings(), datetime.now(UTC))  # retry not due yet (backoff)
    assert env.messages == []
    dispatch_due(db, get_settings(), datetime.now(UTC) + timedelta(minutes=2))
    db.refresh(b)
    assert b.confirmation_email_status == "sent" and env.subjects() == ["Your AI Interview (Round 1 - Skill Showcase) Has Been Scheduled"]


# ---------------------------------------------------------------- phase 4: reminders


def test_reminders_sent_once_each(client, env, db):
    start = day_start(3) + timedelta(hours=4)
    add_window(client, start)
    assert book(client, start).status_code == 201
    from app.config import get_settings
    from app.models import InterviewReminder
    from app.notifications import dispatch_due

    s = get_settings()
    t24 = start - timedelta(hours=24) + timedelta(seconds=5)
    dispatch_due(db, s, t24)
    dispatch_due(db, s, t24 + timedelta(minutes=1))  # second beat tick: nothing new
    assert env.subjects()[1:] == ["Reminder: your AI interview starts tomorrow"]
    t30 = start - timedelta(minutes=30) + timedelta(seconds=5)
    dispatch_due(db, s, t30)
    dispatch_due(db, s, t30)
    assert env.subjects()[1:] == ["Reminder: your AI interview starts tomorrow", "Reminder: your AI interview starts in 30 minutes"]
    assert {r.status for r in db.query(InterviewReminder)} == {"sent"}
    # Reminder links work
    assert link_of(env) == link_of(env, 0)


def test_late_booking_skips_24h_reminder(client, db):
    start = datetime.now(UTC).replace(minute=0, second=0, microsecond=0) + timedelta(hours=5)
    add_window(client, start, hours=1)
    b = book(client, start).json()
    st = {r["offset_minutes"]: r["status"] for r in b["reminders"]}
    assert st == {1440: "skipped", 30: "scheduled"}


def test_stale_claim_is_not_resent(client, env, db):
    start = day_start(3) + timedelta(hours=4)
    add_window(client, start)
    book(client, start)
    from app.config import get_settings
    from app.models import InterviewReminder
    from app.notifications import dispatch_due

    r = db.query(InterviewReminder).filter_by(offset_minutes=1440).one()
    now = start - timedelta(hours=23)
    r.status, r.claimed_at = "sending", now - timedelta(minutes=30)  # a worker died mid-send
    db.commit()
    dispatch_due(db, get_settings(), now)
    db.refresh(r)
    assert r.status == "failed" and len(env.messages) == 1


# ---------------------------------------------------------------- reschedule / cancel


def test_reschedule_revokes_link_and_moves_reminders(client, env, db):
    start = day_start(3) + timedelta(hours=4)
    add_window(client, start)
    b = book(client, start).json()
    old_iid, old_tok = link_of(env)
    new_start = start + timedelta(hours=1)
    r = client.post(f"/api/scheduling/bookings/{b['interview_id']}/reschedule", headers=H, json={"starts_at": new_start.isoformat()})
    assert r.status_code == 200, r.text
    nb = r.json()
    assert nb["starts_at"] == new_start.isoformat().replace("+00:00", "Z") and nb["version"] == 2 and nb["email_status"] == "sent"
    assert env.subjects()[-1] == "Your AI Interview (Round 1 - Skill Showcase) Has Been Rescheduled"
    new_iid, new_tok = link_of(env)
    assert new_iid == old_iid and new_tok != old_tok

    from app.config import get_settings
    from app.models import InterviewReminder
    from app.tokens import check_join

    s = get_settings()
    in_window = new_start - timedelta(minutes=5)
    assert check_join(db, s, old_iid, old_tok, in_window).status == "revoked"
    assert check_join(db, s, new_iid, new_tok, in_window).status == "ok"
    st = sorted((r.booking_version, r.offset_minutes, r.status) for r in db.query(InterviewReminder))
    assert st == [(1, 30, "cancelled"), (1, 1440, "cancelled"), (2, 30, "scheduled"), (2, 1440, "scheduled")]
    # Old slot is free again, new one taken
    slots = [x["starts_at"] for x in client.get("/api/scheduling/available-slots", headers=H).json()["slots"]]
    assert b["starts_at"] in slots and nb["starts_at"] not in slots


def test_reschedule_allowed_only_once(client, env):
    start = day_start(3) + timedelta(hours=4)
    add_window(client, start)
    b = book(client, start).json()
    url = f"/api/scheduling/bookings/{b['interview_id']}/reschedule"
    first = client.post(url, headers=H, json={"starts_at": (start + timedelta(hours=1)).isoformat()})
    assert first.status_code == 200 and first.json()["rescheduled_count"] == 1
    second = client.post(url, headers=H, json={"starts_at": (start + timedelta(minutes=30)).isoformat()})
    assert second.status_code == 409 and second.json()["code"] == "reschedule_limit"


def test_cancel_blocks_entry_frees_slot_and_stops_reminders(client, env, db):
    start = day_start(3) + timedelta(hours=4)
    add_window(client, start)
    b = book(client, start).json()
    iid, tok = link_of(env)
    r = client.post(f"/api/scheduling/bookings/{iid}/cancel", headers=H, json={"reason": "candidate request"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert env.subjects()[-1] == "Your AI interview has been cancelled"

    from app.config import get_settings
    from app.notifications import dispatch_due
    from app.tokens import check_join

    s = get_settings()
    assert check_join(db, s, iid, tok, start).status == "cancelled"
    dispatch_due(db, s, start - timedelta(minutes=20))
    assert len(env.messages) == 2  # no reminders after cancelling
    assert b["starts_at"] in [x["starts_at"] for x in client.get("/api/scheduling/available-slots", headers=H).json()["slots"]]
    # rebooking the freed slot works
    assert book(client, start, email_addr="next@example.com").status_code == 201


# ---------------------------------------------------------------- phase 5: secure joining


def test_join_link_states(client, env, db):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    book(client, start)
    iid, tok = link_of(env)
    from app.config import get_settings
    from app.tokens import check_join

    s = get_settings()
    early = check_join(db, s, iid, tok, start - timedelta(hours=1))
    assert early.status == "too_early" and early.opens_at == start - timedelta(minutes=10)
    assert check_join(db, s, iid, tok, start - timedelta(minutes=9)).status == "ok"
    assert check_join(db, s, iid, tok, start + timedelta(minutes=29)).status == "ok"  # joining late is fine
    assert check_join(db, s, iid, tok, start + timedelta(minutes=30)).status == "expired"
    assert check_join(db, s, iid, tok[:-2] + "xx", start).status == "invalid"
    assert check_join(db, s, "otherInterview1", tok, start).status == "invalid"


def test_join_api_invalid_link_is_logged_without_details(client, db):
    r = client.post("/api/join/validate", headers=H, json={"interview_id": "abcdefgh1234", "token": "nope", "ip": "1.2.3.4"})
    assert r.json() == {"status": "invalid"}
    from app.models import SecurityEvent

    ev = db.query(SecurityEvent).one()
    assert ev.event_type == "join_invalid_link" and ev.ip_address == "1.2.3.4" and ev.interview_id is None


def test_join_api_too_early_returns_schedule(client, env):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    book(client, start)
    iid, tok = link_of(env)
    d = client.post("/api/join/validate", headers=H, json={"interview_id": iid, "token": tok}).json()
    assert d["status"] == "too_early"
    assert d["interview"]["starts_at"] == start.isoformat().replace("+00:00", "Z") and d["interview"]["timezone"] == "Asia/Kolkata"


def test_mark_started_enforces_window_and_status(client, env, monkeypatch):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    book(client, start)
    iid, _ = link_of(env)
    r = client.post("/api/interviews/mark-started", headers=H, json={"interview_id": iid})
    assert r.status_code == 425 and r.json()["code"] == "too_early"

    import app.scheduling_api as api

    monkeypatch.setattr(api, "utcnow", lambda: start + timedelta(minutes=2))
    r = client.post("/api/interviews/mark-started", headers=H, json={"interview_id": iid})
    assert r.status_code == 200 and r.json()["status"] == "in_progress"
    r = client.post("/api/interviews/mark-started", headers=H, json={"interview_id": iid})
    assert r.status_code == 409  # can't start twice
    assert client.post(f"/api/scheduling/bookings/{iid}/cancel", headers=H, json={}).status_code == 409
    r = client.post("/api/interviews/mark-ended", headers=H, json={"interview_id": iid, "status": "completed"})
    assert r.json()["status"] == "completed"


def test_no_show_expires(client, env, db):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    book(client, start)
    from app.config import get_settings
    from app.models import Interview
    from app.notifications import dispatch_due

    dispatch_due(db, get_settings(), start + timedelta(minutes=31))
    assert db.query(Interview).one().status == "expired"

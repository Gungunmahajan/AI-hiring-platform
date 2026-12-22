"""Applications: the record the scheduling page is opened from."""

from __future__ import annotations

import base64
from datetime import timedelta

from tests.test_scheduling import H, JOB, RESUME_TEXT, add_window, client, day_start, db, env, smtp  # noqa: F401  (fixtures)

APPLICATION = {
    "job": JOB,
    "name": "Jane Doe",
    "email": "jane@example.com",
    "phone": "+91 98765 43210",
    "score": 86,
    "decision": "proceed",
    "resume": {"filename": "jane.pdf", "content_base64": base64.b64encode(b"%PDF-1.4 fake").decode(), "text": RESUME_TEXT},
    "score10": 8.6,
    "result": {"shortlisted": True, "band": "shortlisted"},
}


def apply(client, **over):
    return client.post("/api/applications", headers=H, json={**APPLICATION, **over})


def book_for(client, app_id, start, **over):
    body = {"application_id": app_id, "job": JOB, "name": "x y", "email": "attacker@example.com", "starts_at": start.isoformat(), "timezone": "Asia/Kolkata", **over}
    return client.post("/api/scheduling/bookings", headers=H, json=body)


def test_requires_internal_key(client):
    assert client.post("/api/applications", json=APPLICATION).status_code == 401
    assert client.get("/api/applications/" + "a" * 32).status_code == 401


def test_application_is_created_once_per_candidate_and_job(client):
    r1 = apply(client)
    assert r1.status_code == 201, r1.text
    a = r1.json()
    assert a["job_id"] == "python-developer" and a["screening_score"] == 86 and a["screening_decision"] == "proceed" and a["booking"] is None
    r2 = apply(client, score=90)  # applying again updates the same record, no duplicate
    assert r2.json()["id"] == a["id"] and r2.json()["screening_score"] == 90
    assert client.get(f"/api/applications/{a['id']}", headers=H).json()["screening_score"] == 90


def test_unknown_or_malformed_application(client):
    assert client.get("/api/applications/" + "a" * 32, headers=H).status_code == 404
    assert client.get("/api/applications/not-an-id", headers=H).status_code == 422


def test_booking_uses_the_application_not_the_request_body(client, db):
    from app.models import Candidate, InterviewBooking
    from sqlalchemy import select

    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    app = apply(client).json()
    r = book_for(client, app["id"], start)  # the body claims to be someone else
    assert r.status_code == 201, r.text
    assert r.json()["candidate_email"] == "jane@example.com" and r.json()["candidate_name"] == "Jane Doe"
    assert db.scalars(select(Candidate).where(Candidate.email == "attacker@example.com")).first() is None
    assert len(db.scalars(select(InterviewBooking)).all()) == 1
    shown = client.get(f"/api/applications/{app['id']}", headers=H).json()["booking"]
    assert shown["interview_id"] == r.json()["interview_id"] and shown["starts_at"] == start.isoformat().replace("+00:00", "Z")


def test_application_for_another_job_is_refused(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    app = apply(client).json()
    r = book_for(client, app["id"], start, job={**JOB, "id": "qa-engineer", "title": "QA Engineer"})
    assert r.status_code == 409 and r.json()["code"] == "application_mismatch"


def test_second_booking_for_same_application_is_refused(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    app = apply(client).json()
    assert book_for(client, app["id"], start).status_code == 201
    r = book_for(client, app["id"], start + timedelta(minutes=30))
    assert r.status_code == 409 and r.json()["code"] == "already_booked"


def test_slot_taken_by_someone_else(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    a1 = apply(client).json()
    a2 = apply(client, name="Raj Kumar", email="raj@example.com").json()
    assert book_for(client, a1["id"], start).status_code == 201
    r = book_for(client, a2["id"], start)
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"


def test_unknown_application_cannot_book(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    assert book_for(client, "a" * 32, start).status_code == 404


def test_job_details_are_stored_and_returned_with_the_application(client):
    job = {**JOB, "employment_type": "Contract"}
    a = apply(client, job=job).json()
    assert a["job"]["employment_type"] == "Contract"
    assert a["job"]["summary"] == JOB["summary"] and a["job"]["required_skills"] == JOB["required_skills"]
    one = client.get(f"/api/jobs/{JOB['id']}", headers=H)
    assert one.status_code == 200 and one.json()["employment_type"] == "Contract"
    assert client.get("/api/jobs/does-not-exist", headers=H).status_code == 404
    assert client.get(f"/api/jobs/{JOB['id']}").status_code == 401


def test_application_can_be_stored_without_a_score(client):
    r = apply(client, score=None, decision="review")
    assert r.status_code == 201 and r.json()["screening_score"] is None and r.json()["screening_decision"] == "review"


# ---------------------------------------------------------------- HR input, cutoff gate and rounds

CONFIG = {"screening": {"cutoff10": 8, "review_from10": 6},
          "rounds": {"technical": {"minutes": 25, "pass_mark": 7, "next_round": "auto"}, "hr": {"minutes": 15, "pass_mark": 6}}}


def test_hr_input_is_saved_and_listed(client):
    r = client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": CONFIG}})
    assert r.status_code == 200, r.text
    assert r.json()["config"]["screening"]["cutoff10"] == 8
    assert [j["id"] for j in client.get("/api/jobs", headers=H).json()] == ["python-developer"]
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": CONFIG}, "status": "closed"})
    assert client.get("/api/jobs", headers=H).json() == []
    assert len(client.get("/api/jobs?all=true", headers=H).json()) == 1


def test_below_cutoff_cannot_book(client):
    start = day_start(2) + timedelta(hours=4)
    add_window(client, start)
    app = apply(client, score10=5.0, result={"shortlisted": False, "band": "rejected"}).json()
    r = book_for(client, app["id"], start)
    assert r.status_code == 403 and r.json()["code"] == "not_eligible"


def test_two_rounds_with_hr_input_timings(client, db):
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": CONFIG}})
    s1 = day_start(2) + timedelta(hours=4)
    s2 = day_start(2) + timedelta(hours=5)
    add_window(client, s1)
    app = apply(client).json()
    assert book_for(client, app["id"], s2, round="hr").status_code == 403  # HR round before invite
    r1 = book_for(client, app["id"], s1)
    assert r1.status_code == 201, r1.text
    assert r1.json()["round"] == "technical" and r1.json()["duration_minutes"] == 25  # time from HR input
    iid = r1.json()["interview_id"]
    from app.models import Interview
    db.get(Interview, iid).status = "in_progress"
    db.commit()
    end = client.post("/api/interviews/mark-ended", headers=H, json={"interview_id": iid, "status": "completed", "score10": 7.8}).json()
    assert end["stage"] == "r1_done" and end["pass_mark"] == 7 and end["invite"] == "auto"
    adv = client.post(f"/api/applications/{app['id']}/advance", headers=H, json={"schedule_url": "http://localhost:3000/x"})
    assert adv.status_code == 200 and adv.json()["stage"] == "r2_invited" and adv.json()["round_scores"] == {"technical": 7.8}
    r2 = book_for(client, app["id"], s2, round="hr")
    assert r2.status_code == 201, r2.text
    assert r2.json()["round"] == "hr" and r2.json()["duration_minutes"] == 15
    view = client.get(f"/api/applications/{app['id']}", headers=H).json()
    assert view["stage"] == "r2_booked" and view["rounds"]["technical"] and view["rounds"]["hr"]
    d = client.post(f"/api/applications/{app['id']}/decision", headers=H, json={"decision": "selected"})
    assert d.json()["final_decision"] == "selected"


def test_result_mail_goes_two_days_after_hr_decides(client, db, smtp, monkeypatch):
    """HR selects -> nothing is sent yet; once the delay (default 2 days) has passed the selection mail goes out exactly once."""
    from datetime import datetime, timezone
    from app.config import get_settings
    from app.models import Application
    from app.scheduling_api import send_due_result_mails

    sink, _ = smtp
    monkeypatch.setenv("SMTP_USERNAME", "")  # the sink has no login, the machine's real .env may
    get_settings.cache_clear()
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": CONFIG}})
    app = apply(client).json()
    d = client.post(f"/api/applications/{app['id']}/decision", headers=H, json={"decision": "selected"}).json()
    assert d["result_mail"]["status"] == "pending"
    row = db.get(Application, app["id"])
    wait = row.result_mail_at - datetime.now(timezone.utc)
    assert timedelta(hours=47) < wait <= timedelta(hours=48)  # 2 days by default
    n0 = len(sink.messages)
    assert send_due_result_mails(db, get_settings()) == 0 and len(sink.messages) == n0  # not due yet
    row.result_mail_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    assert send_due_result_mails(db, get_settings()) == 1
    assert len(sink.messages) == n0 + 1 and "selected" in sink.messages[-1].get("Subject", "").lower()
    assert send_due_result_mails(db, get_settings()) == 0 and len(sink.messages) == n0 + 1  # never twice
    assert client.get(f"/api/applications/{app['id']}", headers=H).json()["result_mail"]["status"] == "sent"


# ---------------------------------------------------------------- extra rounds (Round 3+, keys "x1", "x2" ...)

EXTRA_CONFIG = {**CONFIG, "extraRounds": [{"id": "r3", "name": "Panel Chat", "minutes": 12, "passMark": 6, "inviteDays": 2}]}


def _finish(client, db, iid, score):
    from app.models import Interview
    db.get(Interview, iid).status = "in_progress"
    db.commit()
    return client.post("/api/interviews/mark-ended", headers=H, json={"interview_id": iid, "status": "completed", "score10": score}).json()


def test_round_three_is_booked_after_round_two_and_is_the_last_round(client, db, smtp, monkeypatch):
    from app.config import get_settings
    from app.models import Application
    from app.scheduling_api import send_due_round2_invites

    sink, _ = smtp
    monkeypatch.setenv("SMTP_USERNAME", "")
    get_settings.cache_clear()
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": EXTRA_CONFIG}})
    slots = [day_start(2) + timedelta(hours=h) for h in (4, 5, 6)]
    add_window(client, slots[0])
    app = apply(client).json()
    assert book_for(client, app["id"], slots[2], round="x1").status_code == 403  # no invite yet
    iid1 = book_for(client, app["id"], slots[0]).json()["interview_id"]
    end1 = _finish(client, db, iid1, 7.8)
    assert end1["stage"] == "r1_done" and end1["is_last"] is False and end1["next_round"] == "hr"
    client.post(f"/api/applications/{app['id']}/advance", headers=H, json={"schedule_url": "http://localhost:3000/x"})
    iid2 = book_for(client, app["id"], slots[1], round="hr").json()["interview_id"]
    end2 = _finish(client, db, iid2, 8.0)
    # Round 2 is no longer the last round: its end offers Round 3 after HR's inviteDays (2 days), and no result mail yet
    assert end2["stage"] == "r2_done" and end2["is_last"] is False and end2["next_round"] == "x1" and end2["invite_delay_hours"] == 48
    assert book_for(client, app["id"], slots[2], round="x1").status_code == 403  # invite not sent yet
    n0 = len(sink.messages)
    adv = client.post(f"/api/applications/{app['id']}/advance", headers=H, json={"schedule_url": "http://localhost:3000/x", "delay_hours": 48}).json()
    assert adv["stage"] == "r2_done"  # delayed: nothing sent yet
    row = db.get(Application, app["id"])
    from datetime import datetime, timezone
    row.r2_invite_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    assert send_due_round2_invites(db, get_settings()) == 1
    assert client.get(f"/api/applications/{app['id']}", headers=H).json()["stage"] == "r3_invited"
    mail = sink.messages[-1]
    assert len(sink.messages) == n0 + 1 and "Round 2" in mail["Subject"] and "Panel Chat" in mail["Subject"]
    r3 = book_for(client, app["id"], slots[2], round="x1")
    assert r3.status_code == 201, r3.text
    assert r3.json()["round"] == "x1" and r3.json()["duration_minutes"] == 12
    assert any("Round 3 - Panel Chat" in m.get_body(("plain",)).get_content() for m in sink.messages[n0 + 1:])  # confirmation names the round
    assert "Round 3 - Panel Chat" in mail.get_body(("plain",)).get_content()  # so does the invite
    end3 = _finish(client, db, r3.json()["interview_id"], 7.0)
    assert end3["stage"] == "r3_done" and end3["is_last"] is True and end3["pass_mark"] == 6 and end3["next_round"] is None
    view = client.get(f"/api/applications/{app['id']}", headers=H).json()
    assert view["rounds"]["x1"] and view["round_scores"]["x1"] == 7.0
    # the "result after N days" note now belongs to Round 3, not Round 2
    from app.scheduling_api import _result_note
    from app.models import Job
    job = db.get(Job, "python-developer")
    assert "within 2 days" in _result_note(job)
    done = client.post(f"/api/interviews/{r3.json()['interview_id']}/completion-email", headers=H).json()
    assert done["status"] == "sent"
    assert "within 2 days" in str(sink.messages[-1].get_body(("plain",)).get_content())
    done2 = client.post(f"/api/interviews/{iid2}/completion-email", headers=H).json()
    assert done2["status"] == "sent" and "within" not in sink.messages[-1].get_body(("plain",)).get_content()


def test_round_two_off_goes_from_round_one_to_the_extra_round(client, db):
    cfg = {**EXTRA_CONFIG, "rounds": {**CONFIG["rounds"], "hr": {**CONFIG["rounds"]["hr"], "enabled": False}}}
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": cfg}})
    s1, s3 = day_start(2) + timedelta(hours=4), day_start(2) + timedelta(hours=5)
    add_window(client, s1)
    app = apply(client).json()
    end1 = _finish(client, db, book_for(client, app["id"], s1).json()["interview_id"], 8.0)
    assert end1["next_round"] == "x1" and end1["is_last"] is False
    assert client.post(f"/api/applications/{app['id']}/advance", headers=H, json={"schedule_url": "http://localhost:3000/x"}).json()["stage"] == "r3_invited"
    assert book_for(client, app["id"], s3, round="hr").status_code == 403
    assert book_for(client, app["id"], s3, round="x1").status_code == 201


def test_unknown_extra_round_is_refused(client):
    client.put("/api/hr/jobs/python-developer", headers=H, json={"job": {**JOB, "config": CONFIG}})  # no extra rounds
    app = apply(client).json()
    assert book_for(client, app["id"], day_start(2) + timedelta(hours=4), round="x1").status_code in (400, 403)
    assert book_for(client, app["id"], day_start(2) + timedelta(hours=4), round="bogus").status_code == 422

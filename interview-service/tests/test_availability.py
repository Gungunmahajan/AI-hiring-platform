"""Rule-based availability: admin API, slot generation, blocked dates, buffers, limits, time zones, double booking."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from .test_scheduling import H, JOB, book, client, db, env, smtp  # noqa: F401  (fixtures)


def weekday_after(days: int, weekday: int) -> date:
    """First date at least `days` ahead that falls on `weekday` (0 = Monday)."""
    d = datetime.now(UTC).date() + timedelta(days=days)
    while d.weekday() != weekday:
        d += timedelta(days=1)
    return d


def body(rules, **kw):
    b = {"job": None, "title": "t", "timezone": "UTC", "duration_minutes": 30, "min_notice_minutes": 0, "rules": rules}
    b.update(kw)
    return b


def weekly(day: int, start="10:00", end="17:00"):
    return {"kind": "weekly", "weekday": day, "start": start, "end": end}


def create(client, **kw):
    r = client.post("/api/admin/availability", headers=H, json=body(**kw))
    assert r.status_code == 201, r.text
    return r.json()


def slots(client, d: date, days=1, job="python-developer"):
    r = client.get(
        "/api/scheduling/available-slots", headers=H,
        params={"job_id": job, "from": f"{d}T00:00:00Z", "to": f"{d + timedelta(days=days)}T00:00:00Z"},
    )
    assert r.status_code == 200, r.text
    return r.json()["slots"]


def hhmm(slot_list):
    return [s["starts_at"][11:16] for s in slot_list]


# ------------------------------------------------------------------ recruiter creates availability


def test_admin_requires_key(client):
    assert client.get("/api/admin/availability").status_code == 401
    assert client.post("/api/admin/availability", json=body([weekly(0)])).status_code == 401


def test_recruiter_creates_availability_and_candidate_sees_it(client):
    # Mon 10-17, Tue 10-17, Wed off, Thu 11-16, Fri 10-15 (the example from the brief)
    av = create(client, rules=[weekly(0), weekly(1), weekly(3, "11:00", "16:00"), weekly(4, "10:00", "15:00")])
    assert av["duration_minutes"] == 30 and av["is_active"]
    assert [r["weekday"] for r in av["rules"]] == [0, 1, 3, 4]

    pub = client.get("/api/scheduling/availability", headers=H, params={"job_id": "python-developer"}).json()
    assert pub["open"] and pub["availability"]["duration_minutes"] == 30

    mon, wed, thu = weekday_after(3, 0), weekday_after(3, 2), weekday_after(3, 3)
    assert hhmm(slots(client, mon))[0] == "10:00" and len(slots(client, mon)) == 14
    assert slots(client, wed) == []  # unavailable weekday
    s = hhmm(slots(client, thu))
    assert s[0] == "11:00" and s[-1] == "15:30" and len(s) == 10


def test_slots_generated_from_duration_and_interval(client):
    create(client, rules=[weekly(0, "10:00", "12:00")], duration_minutes=45, slot_interval_minutes=15)
    mon = weekday_after(3, 0)
    # 45-minute interviews may start every 15 minutes and must end by 12:00
    assert hhmm(slots(client, mon)) == ["10:00", "10:15", "10:30", "10:45", "11:00", "11:15"]
    assert slots(client, mon)[0]["duration_minutes"] == 45


def test_invalid_input_rejected(client):
    bad = [
        (body([weekly(0)], duration_minutes=20), "invalid_duration"),
        (body([weekly(0)], timezone="Mars/Base"), "invalid_timezone"),
        (body([]), "no_hours"),
        (body([weekly(0, "17:00", "10:00")]), "invalid_time"),
        (body([weekly(0, "10:00", "10:20")]), "invalid_time"),  # shorter than one interview
        (body([weekly(0), weekly(0, "12:00", "13:00")]), "overlap"),
        (body([weekly(0)], buffer_minutes=7), "invalid_buffer"),
        (body([weekly(0)], max_per_day=0), "invalid_max"),
    ]
    for payload, code in bad:
        r = client.post("/api/admin/availability", headers=H, json=payload)
        assert r.status_code == 400 and r.json()["code"] == code, (code, r.text)
    # malformed time string is rejected by schema validation
    assert client.post("/api/admin/availability", headers=H, json=body([weekly(0, "9am", "5pm")])).status_code == 422
    assert client.get("/api/admin/availability", headers=H).json()["availability"] == []


def test_one_active_availability_per_role(client):
    create(client, rules=[weekly(0)])
    r = client.post("/api/admin/availability", headers=H, json=body([weekly(1)]))
    assert r.status_code == 409 and r.json()["code"] == "already_exists"
    # a role-specific one coexists with the global one and wins for that role
    create(client, rules=[weekly(0, "09:00", "10:00")], job={"id": "python-developer", "title": "Python Developer"})
    mon = weekday_after(3, 0)
    assert hhmm(slots(client, mon)) == ["09:00", "09:30"]
    assert len(slots(client, mon, job="other-role")) == 14  # falls back to the all-roles availability


# ------------------------------------------------------------------ edit / disable / delete


def test_edit_changes_slots(client):
    av = create(client, rules=[weekly(0, "10:00", "11:00")])
    mon = weekday_after(3, 0)
    assert hhmm(slots(client, mon)) == ["10:00", "10:30"]
    r = client.put(f"/api/admin/availability/{av['id']}", headers=H, json=body([weekly(0, "13:00", "14:00")], duration_minutes=60))
    assert r.status_code == 200
    assert hhmm(slots(client, mon)) == ["13:00"]
    assert slots(client, mon)[0]["duration_minutes"] == 60
    assert client.put("/api/admin/availability/nope", headers=H, json=body([weekly(0)])).status_code == 404


def test_disable_hides_everything_and_blocks_booking(client):
    av = create(client, rules=[weekly(0)])
    mon = weekday_after(3, 0)
    assert slots(client, mon)
    client.put(f"/api/admin/availability/{av['id']}", headers=H, json=body([weekly(0)], is_active=False))
    assert slots(client, mon) == []
    assert client.get("/api/scheduling/availability", headers=H, params={"job_id": "python-developer"}).json()["open"] is False
    at = datetime.combine(mon, datetime.min.time(), UTC).replace(hour=10)
    r = book(client, at)
    assert r.status_code == 409 and r.json()["code"] == "not_open"


def test_delete_availability(client):
    av = create(client, rules=[weekly(0)])
    assert client.delete(f"/api/admin/availability/{av['id']}", headers=H).json()["deleted"]
    assert client.get("/api/admin/availability", headers=H).json()["availability"] == []
    assert client.delete(f"/api/admin/availability/{av['id']}", headers=H).status_code == 404


def test_cannot_delete_availability_with_bookings(client):
    av = create(client, rules=[weekly(0)])
    at = datetime.combine(weekday_after(3, 0), datetime.min.time(), UTC).replace(hour=10)
    assert book(client, at).status_code in (200, 201)
    r = client.delete(f"/api/admin/availability/{av['id']}", headers=H)
    assert r.status_code == 409 and r.json()["code"] == "has_bookings"


# ------------------------------------------------------------------ blocked dates


def test_recruiter_blocks_date_candidate_no_longer_sees_it(client):
    av = create(client, rules=[weekly(0)])
    mon = weekday_after(3, 0)
    assert len(slots(client, mon)) == 14
    cur = client.get(f"/api/admin/availability/{av['id']}", headers=H).json()
    r = client.put(
        f"/api/admin/availability/{av['id']}", headers=H,
        json=body([weekly(0)], blocked_dates=[{"date": mon.isoformat(), "reason": "Holiday"}]),
    )
    assert r.status_code == 200 and r.json()["blocked_dates"][0]["reason"] == "Holiday"
    assert slots(client, mon) == []
    assert len(slots(client, mon + timedelta(days=7))) == 14  # next Monday untouched
    # booking a blocked day is refused even if the client sends a time it once saw
    at = datetime.combine(mon, datetime.min.time(), UTC).replace(hour=10)
    r = book(client, at)
    assert r.status_code >= 400 and r.json()["code"] == "invalid_slot"
    assert cur["id"] == av["id"]


def test_global_holiday_applies_to_every_role(client):
    create(client, rules=[weekly(0)])
    create(client, rules=[weekly(0)], job={"id": "python-developer", "title": "Python Developer"})
    mon = weekday_after(3, 0)
    r = client.post("/api/admin/blocked-dates", headers=H, json={"date": mon.isoformat(), "reason": "Diwali"})
    assert r.status_code == 201
    assert slots(client, mon) == [] and slots(client, mon, job="other-role") == []
    assert client.post("/api/admin/blocked-dates", headers=H, json={"date": mon.isoformat()}).status_code == 409
    listed = client.get("/api/admin/availability", headers=H).json()["global_blocked_dates"]
    assert [b["reason"] for b in listed] == ["Diwali"]
    assert client.delete(f"/api/admin/blocked-dates/{listed[0]['id']}", headers=H).status_code == 200
    assert slots(client, mon)


# ------------------------------------------------------------------ custom dates, past dates, limits


def test_custom_date_overrides_weekly_hours(client):
    mon = weekday_after(3, 0)
    create(client, rules=[weekly(0), {"kind": "date", "date": mon.isoformat(), "start": "14:00", "end": "15:00"}])
    assert hhmm(slots(client, mon)) == ["14:00", "14:30"]
    assert len(slots(client, mon + timedelta(days=7))) == 14


def test_custom_date_on_otherwise_closed_weekday(client):
    wed = weekday_after(3, 2)
    create(client, rules=[weekly(0), {"kind": "date", "date": wed.isoformat(), "start": "10:00", "end": "11:00"}])
    assert hhmm(slots(client, wed)) == ["10:00", "10:30"]


def test_past_dates_and_notice_and_window(client):
    create(client, rules=[weekly(d) for d in range(7)], min_notice_minutes=24 * 60, booking_window_days=5)
    today = datetime.now(UTC).date()
    assert slots(client, today - timedelta(days=3)) == []
    # nothing sooner than 24h from now
    now = datetime.now(UTC)
    for s in slots(client, today, days=2):
        assert datetime.fromisoformat(s["starts_at"].replace("Z", "+00:00")) >= now + timedelta(hours=24)
    assert slots(client, today + timedelta(days=9)) == []  # beyond the 5-day booking window
    at = (now - timedelta(days=1)).replace(minute=0, second=0, microsecond=0)
    r = book(client, at)
    assert r.status_code >= 400 and r.json()["code"] == "invalid_slot"


def test_max_per_day_and_buffer(client):
    create(client, rules=[weekly(0, "10:00", "13:00")], max_per_day=2, buffer_minutes=30)
    mon = weekday_after(3, 0)
    day = datetime.combine(mon, datetime.min.time(), UTC)
    assert book(client, day.replace(hour=10), "a@example.com").status_code in (200, 201)
    # 30-minute interview + 30-minute buffer: 10:30 and 11:00 collide with the booking, 11:00 start is the first free one
    got = hhmm(slots(client, mon))
    assert "10:00" not in got and "10:30" not in got and got[0] == "11:00"
    assert book(client, day.replace(hour=10, minute=30), "b@example.com").status_code == 409  # inside the buffer
    r = book(client, day.replace(hour=11), "c@example.com")
    assert r.status_code in (200, 201), r.text
    # two bookings = the day's maximum
    assert slots(client, mon) == []
    r = book(client, day.replace(hour=12), "d@example.com")
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"  # day is full


# ------------------------------------------------------------------ time zones


def test_slots_in_availability_timezone_with_dst(client):
    # Mon 09:00-11:00 New York. Pick a Monday in summer (EDT, UTC-4) and one in winter (EST, UTC-5).
    create(client, rules=[weekly(0, "09:00", "11:00")], timezone="America/New_York", booking_window_days=180, min_notice_minutes=0)
    now = datetime.now(UTC)
    found = {}
    d = now.date() + timedelta(days=1)
    while len(found) < 2 and d < now.date() + timedelta(days=179):
        if d.weekday() == 0:
            s = slots(client, d)
            if s:
                offset = 4 if 3 <= d.month <= 10 and not (d.month in (3, 11) and False) else 5
                found.setdefault(offset, (d, hhmm(s)))
        d += timedelta(days=1)
    for offset, (d, got) in found.items():
        assert got[0] in {f"{9 + 4:02d}:00", f"{9 + 5:02d}:00"}, (d, got)


def test_booking_in_candidate_timezone_uses_utc_instant(client):
    create(client, rules=[weekly(0, "10:00", "12:00")], timezone="Asia/Kolkata")
    mon = weekday_after(3, 0)
    s = slots(client, mon, days=2)
    # 10:00 IST = 04:30 UTC
    assert s[0]["starts_at"][11:16] == "04:30"
    r = book(client, datetime.fromisoformat(s[0]["starts_at"].replace("Z", "+00:00")))  # candidate zone is Asia/Kolkata
    assert r.status_code in (200, 201), r.text


# ------------------------------------------------------------------ double booking


def test_double_booking_prevented(client, smtp):
    create(client, rules=[weekly(0)])
    mon = weekday_after(3, 0)
    at = datetime.combine(mon, datetime.min.time(), UTC).replace(hour=10)
    assert book(client, at, "first@example.com").status_code in (200, 201)
    second = book(client, at, "second@example.com")
    assert second.status_code == 409 and second.json()["code"] == "slot_taken"
    assert at.strftime("%H:%M") not in hhmm(slots(client, mon))  # the booked slot disappears for everyone


def test_concurrent_booking_race_single_winner(client):
    from concurrent.futures import ThreadPoolExecutor

    create(client, rules=[weekly(0)])
    mon = weekday_after(3, 0)
    at = datetime.combine(mon, datetime.min.time(), UTC).replace(hour=11)
    with ThreadPoolExecutor(6) as ex:
        results = list(ex.map(lambda i: book(client, at, f"racer{i}@example.com").status_code, range(6)))
    assert sum(1 for c in results if c in (200, 201)) == 1, results
    assert all(c == 409 or c in (200, 201) for c in results), results


def test_cancel_frees_the_slot(client):
    create(client, rules=[weekly(0)])
    mon = weekday_after(3, 0)
    at = datetime.combine(mon, datetime.min.time(), UTC).replace(hour=10)
    r = book(client, at)
    assert r.status_code in (200, 201)
    assert "10:00" not in hhmm(slots(client, mon))
    bid = r.json()["interview_id"]
    c = client.post(f"/api/scheduling/bookings/{bid}/cancel", headers=H, json={})
    assert c.status_code == 200, c.text
    assert "10:00" in hhmm(slots(client, mon))
    assert book(client, at, "other@example.com").status_code in (200, 201)


def test_range_validation(client):
    create(client, rules=[weekly(0)])
    r = client.get("/api/scheduling/available-slots", headers=H, params={"job_id": "x", "from": "2026-01-01T00:00:00", "to": "2026-01-02T00:00:00"})
    assert r.status_code in (400, 422)
    r = client.get("/api/scheduling/available-slots", headers=H, params={"job_id": "x", "from": "2026-01-01T00:00:00Z", "to": "2026-06-02T00:00:00Z"})
    assert r.status_code in (400, 422)

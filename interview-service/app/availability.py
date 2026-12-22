"""Recruiter availability: configuration (weekly hours, custom dates, blocked dates) and the slot engine.

Slots are never stored in advance and never hard-coded. They are generated on request from the rules in the
database, in the recruiter's time zone, then reduced by blocked dates, existing bookings (plus buffer), the
per-day maximum, minimum notice and the booking window. Candidates only ever see slots this engine returns,
and the booking code asks the same engine again (under a row lock) before saving.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .errors import BookingError
from .models import (
    AvailabilityRule,
    BlockedDate,
    BookingStatus,
    InterviewAvailability,
    InterviewBooking,
)

DURATIONS = (15, 30, 45, 60)
HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
MAX_RULES = 60
MAX_BLOCKED = 400


@dataclass
class RuleInput:
    kind: str  # weekly | date
    start: str  # HH:MM (local to the availability's time zone)
    end: str
    weekday: int | None = None  # 0 = Monday
    on_date: date | None = None


@dataclass
class AvailabilityInput:
    job_id: str | None
    timezone: str
    duration_minutes: int
    rules: list[RuleInput]
    title: str = ""
    slot_interval_minutes: int | None = None  # default: the duration
    buffer_minutes: int = 0
    max_per_day: int | None = None
    min_notice_minutes: int = 120
    booking_window_days: int = 30
    is_active: bool = True
    blocked: list[tuple[date, str]] = field(default_factory=list)
    created_by: str | None = None


def _t(v: str) -> time:
    return time(int(v[:2]), int(v[3:5]))


def _fmt(t: time) -> str:
    return f"{t.hour:02d}:{t.minute:02d}"


def validate_timezone(tz: str) -> str:
    try:
        ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError, OSError) as e:
        raise BookingError("invalid_timezone", "Please choose a valid time zone.") from e
    return tz


def validate_input(inp: AvailabilityInput) -> None:
    validate_timezone(inp.timezone)
    if inp.duration_minutes not in DURATIONS:
        raise BookingError("invalid_duration", "Interview duration must be 15, 30, 45 or 60 minutes.")
    interval = inp.slot_interval_minutes or inp.duration_minutes
    if not (5 <= interval <= 120) or interval % 5:
        raise BookingError("invalid_interval", "Slot interval must be between 5 and 120 minutes, in steps of 5.")
    if not (0 <= inp.buffer_minutes <= 120) or inp.buffer_minutes % 5:
        raise BookingError("invalid_buffer", "Buffer must be between 0 and 120 minutes, in steps of 5.")
    if inp.max_per_day is not None and not (1 <= inp.max_per_day <= 100):
        raise BookingError("invalid_max", "Maximum interviews per day must be between 1 and 100.")
    if not (0 <= inp.min_notice_minutes <= 60 * 24 * 14):
        raise BookingError("invalid_notice", "Minimum notice must be between 0 and 14 days.")
    if not (1 <= inp.booking_window_days <= 180):
        raise BookingError("invalid_window", "Booking window must be between 1 and 180 days.")
    if len(inp.rules) > MAX_RULES or len(inp.blocked) > MAX_BLOCKED:
        raise BookingError("too_many", "Too many rules or blocked dates.")
    if not inp.rules:
        raise BookingError("no_hours", "Add at least one available weekday or custom date.")

    seen: dict[tuple, list[tuple[time, time]]] = {}
    for r in inp.rules:
        if r.kind not in ("weekly", "date"):
            raise BookingError("invalid_rule", "Unknown rule type.")
        if not (HHMM.match(r.start) and HHMM.match(r.end)):
            raise BookingError("invalid_time", "Times must look like 09:30.")
        s, e = _t(r.start), _t(r.end)
        if e <= s:
            raise BookingError("invalid_time", "The end time must be after the start time.")
        if (e.hour * 60 + e.minute) - (s.hour * 60 + s.minute) < inp.duration_minutes:
            raise BookingError("invalid_time", f"{r.start}–{r.end} is shorter than one {inp.duration_minutes}-minute interview.")
        if r.kind == "weekly":
            if r.weekday is None or not (0 <= r.weekday <= 6):
                raise BookingError("invalid_rule", "Weekday must be 0 (Monday) to 6 (Sunday).")
            key: tuple = ("w", r.weekday)
        else:
            if r.on_date is None:
                raise BookingError("invalid_rule", "A custom date is required.")
            key = ("d", r.on_date)
        for s2, e2 in seen.setdefault(key, []):
            if s < e2 and s2 < e:
                raise BookingError("overlap", "Two time ranges on the same day overlap.")
        seen[key].append((s, e))

    if len({d for d, _ in inp.blocked}) != len(inp.blocked):
        raise BookingError("duplicate_block", "The same date is blocked twice.")


# ---------------------------------------------------------------- CRUD


def _other_active(db: Session, job_id: str | None, exclude_id: str | None) -> InterviewAvailability | None:
    q = select(InterviewAvailability).where(InterviewAvailability.is_active.is_(True))
    q = q.where(InterviewAvailability.job_id.is_(None) if job_id is None else InterviewAvailability.job_id == job_id)
    if exclude_id:
        q = q.where(InterviewAvailability.id != exclude_id)
    return db.scalars(q).first()


def save_availability(db: Session, inp: AvailabilityInput, av: InterviewAvailability | None = None) -> InterviewAvailability:
    """Creates or replaces (rules + blocked dates are replaced as a whole). Does not commit."""
    validate_input(inp)
    if inp.is_active and _other_active(db, inp.job_id, av.id if av else None):
        raise BookingError(
            "already_exists",
            "This role already has active availability. Edit or disable it instead of creating a second one." if inp.job_id else "Availability for all roles already exists. Edit it instead.",
            409,
        )
    if av is None:
        av = InterviewAvailability(created_by=inp.created_by)
        db.add(av)
    av.job_id = inp.job_id
    av.title = inp.title.strip()[:120]
    av.timezone = inp.timezone
    av.duration_minutes = inp.duration_minutes
    av.slot_interval_minutes = inp.slot_interval_minutes or inp.duration_minutes
    av.buffer_minutes = inp.buffer_minutes
    av.max_per_day = inp.max_per_day
    av.min_notice_minutes = inp.min_notice_minutes
    av.booking_window_days = inp.booking_window_days
    av.is_active = inp.is_active
    av.rules.clear()
    av.blocked.clear()
    db.flush()  # delete the old rows first
    for r in inp.rules:
        av.rules.append(AvailabilityRule(kind=r.kind, weekday=r.weekday if r.kind == "weekly" else None, on_date=r.on_date if r.kind == "date" else None, start_time=_t(r.start), end_time=_t(r.end)))
    for d, reason in inp.blocked:
        av.blocked.append(BlockedDate(blocked_on=d, reason=reason.strip()[:160]))
    db.flush()
    return av


def delete_availability(db: Session, av: InterviewAvailability) -> None:
    n = db.scalars(select(InterviewBooking.id).where(InterviewBooking.availability_id == av.id).limit(1)).first()
    if n:
        raise BookingError("has_bookings", "This availability has bookings, so it can't be deleted. Disable it instead.", 409)
    db.delete(av)
    db.flush()


def get_availability(db: Session, availability_id: str) -> InterviewAvailability:
    av = db.get(InterviewAvailability, availability_id)
    if av is None:
        raise BookingError("not_found", "Availability not found.", 404)
    return av


def list_availability(db: Session, only_active: bool = False) -> list[InterviewAvailability]:
    q = select(InterviewAvailability).order_by(InterviewAvailability.created_at)
    if only_active:
        q = q.where(InterviewAvailability.is_active.is_(True))
    return list(db.scalars(q))


def resolve_for_job(db: Session, job_id: str | None) -> InterviewAvailability | None:
    """The active availability that applies to a job: its own, else the 'all roles' one."""
    if job_id:
        own = db.scalars(select(InterviewAvailability).where(InterviewAvailability.job_id == job_id, InterviewAvailability.is_active.is_(True))).first()
        if own:
            return own
    return db.scalars(select(InterviewAvailability).where(InterviewAvailability.job_id.is_(None), InterviewAvailability.is_active.is_(True))).first()


def global_blocked(db: Session) -> list[BlockedDate]:
    return list(db.scalars(select(BlockedDate).where(BlockedDate.availability_id.is_(None)).order_by(BlockedDate.blocked_on)))


def add_global_block(db: Session, on: date, reason: str) -> BlockedDate:
    if db.scalars(select(BlockedDate).where(BlockedDate.availability_id.is_(None), BlockedDate.blocked_on == on)).first():
        raise BookingError("duplicate_block", "That date is already blocked.", 409)
    b = BlockedDate(availability_id=None, blocked_on=on, reason=reason.strip()[:160])
    db.add(b)
    db.flush()
    return b


def remove_global_block(db: Session, block_id: str) -> None:
    b = db.get(BlockedDate, block_id)
    if b is None or b.availability_id is not None:
        raise BookingError("not_found", "Blocked date not found.", 404)
    db.delete(b)
    db.flush()


# ---------------------------------------------------------------- the slot engine


def local_to_utc(naive: datetime, tz: ZoneInfo) -> datetime | None:
    """Wall-clock time in `tz` → UTC. None if that time doesn't exist (daylight-saving gap)."""
    aware = naive.replace(tzinfo=tz)
    utc = aware.astimezone(UTC)
    return utc if utc.astimezone(tz).replace(tzinfo=None) == naive else None


def _day_intervals(rules: list[AvailabilityRule], d: date) -> list[tuple[time, time]]:
    custom = [r for r in rules if r.kind == "date" and r.on_date == d]  # a custom date replaces the weekly hours
    use = custom or [r for r in rules if r.kind == "weekly" and r.weekday == d.weekday()]
    return sorted((r.start_time, r.end_time) for r in use)


def blocked_dates(db: Session, av: InterviewAvailability) -> set[date]:
    rows = db.scalars(select(BlockedDate).where(or_(BlockedDate.availability_id == av.id, BlockedDate.availability_id.is_(None))))
    return {b.blocked_on for b in rows}


def bookable_range(av: InterviewAvailability, now: datetime) -> tuple[datetime, datetime]:
    return now + timedelta(minutes=av.min_notice_minutes), now + timedelta(days=av.booking_window_days)


def generate_slots(
    db: Session,
    av: InterviewAvailability,
    frm: datetime,
    to: datetime,
    now: datetime,
    *,
    ignore_booking_id: str | None = None,
    respect_bookings: bool = True,
) -> list[datetime]:
    """Bookable start times (UTC) in [frm, to). `respect_bookings=False` skips the booking-related reductions
    (used only to tell 'not offered' apart from 'just taken')."""
    if not av.is_active:
        return []
    earliest, latest = bookable_range(av, now)
    lo, hi = max(frm, earliest), min(to, latest + timedelta(seconds=1))
    if lo >= hi:
        return []

    tz = ZoneInfo(av.timezone)
    dur = timedelta(minutes=av.duration_minutes)
    step = timedelta(minutes=av.slot_interval_minutes)
    buf = timedelta(minutes=av.buffer_minutes)
    blocked = blocked_dates(db, av)

    booked: list[tuple[datetime, datetime]] = []
    per_day: dict[date, int] = {}
    if respect_bookings:
        q = select(InterviewBooking).where(
            InterviewBooking.availability_id == av.id,
            InterviewBooking.status == BookingStatus.confirmed,
            InterviewBooking.starts_at < hi + dur + buf + timedelta(days=1),
            InterviewBooking.ends_at > lo - buf - timedelta(days=1),
        )
        for b in db.scalars(q):
            if b.id == ignore_booking_id:
                continue
            booked.append((b.starts_at, b.ends_at))
            d = b.starts_at.astimezone(tz).date()
            per_day[d] = per_day.get(d, 0) + 1

    out: set[datetime] = set()
    day = lo.astimezone(tz).date() - timedelta(days=1)
    last = hi.astimezone(tz).date() + timedelta(days=1)
    while day <= last:
        if day not in blocked and not (respect_bookings and av.max_per_day is not None and per_day.get(day, 0) >= av.max_per_day):
            for s, e in _day_intervals(av.rules, day):
                cur, end = datetime.combine(day, s), datetime.combine(day, e)
                while cur + dur <= end:
                    start = local_to_utc(cur, tz)
                    if start is not None and lo <= start < hi:
                        stop = start + dur
                        if not any(start < b_end + buf and b_start < stop + buf for b_start, b_end in booked):
                            out.add(start)
                    cur += step
        day += timedelta(days=1)
    return sorted(out)


def describe_rules(av: InterviewAvailability) -> list[dict]:
    return [
        {
            "id": r.id,
            "kind": r.kind,
            "weekday": r.weekday,
            "date": r.on_date.isoformat() if r.on_date else None,
            "start": _fmt(r.start_time),
            "end": _fmt(r.end_time),
        }
        for r in sorted(av.rules, key=lambda r: (r.kind, r.weekday if r.weekday is not None else 9, r.on_date or date.min, r.start_time))
    ]

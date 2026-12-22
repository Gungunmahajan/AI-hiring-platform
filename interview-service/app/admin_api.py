"""Recruiter/admin API: manage availability. Server-to-server (X-Internal-Key); the Next.js server only forwards
requests that carry a valid admin session, so browsers never reach this directly."""

from __future__ import annotations

import logging
from datetime import date as Date, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .availability import (
    AvailabilityInput,
    RuleInput,
    add_global_block,
    delete_availability,
    describe_rules,
    generate_slots,
    get_availability,
    global_blocked,
    list_availability,
    remove_global_block,
    save_availability,
)
from .db import get_db, utcnow
from .errors import BookingError
from .models import BookingStatus, InterviewBooking, Job
from .scheduling import JobInput, upsert_job
from .security import Internal

log = logging.getLogger("interview.admin")
router = APIRouter(prefix="/api/admin", dependencies=[Internal])
DB = Annotated[Session, Depends(get_db)]

Time = Annotated[str, Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class JobIn(BaseModel):
    id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
    title: Annotated[str, Field(min_length=2, max_length=160)]
    team: str | None = None
    summary: Annotated[str, Field(max_length=5000)] = ""
    responsibilities: list[str] = []
    required_skills: list[str] = []
    preferred_skills: list[str] = []
    experience_min: int | None = None
    experience_max: int | None = None


class RuleIn(BaseModel):
    kind: Literal["weekly", "date"]
    start: Time
    end: Time
    weekday: Annotated[int | None, Field(ge=0, le=6)] = None  # 0 = Monday
    date: Date | None = None


class BlockedIn(BaseModel):
    date: Date
    reason: Annotated[str, Field(max_length=160)] = ""


class AvailabilityBody(BaseModel):
    job: JobIn | None = None  # None = all roles
    title: Annotated[str, Field(max_length=120)] = ""
    timezone: Annotated[str, Field(min_length=1, max_length=64)]
    duration_minutes: int
    slot_interval_minutes: int | None = None
    buffer_minutes: int = 0
    max_per_day: int | None = None
    min_notice_minutes: int = 120
    booking_window_days: int = 30
    is_active: bool = True
    rules: list[RuleIn]
    blocked_dates: list[BlockedIn] = []


class GlobalBlockIn(BaseModel):
    date: Date
    reason: Annotated[str, Field(max_length=160)] = ""


def iso(d: datetime | None) -> str | None:
    return d.isoformat().replace("+00:00", "Z") if d else None


def err(e: BookingError) -> JSONResponse:
    return JSONResponse(status_code=e.status, content={"detail": e.message, "code": e.code})


def to_input(db: Session, body: AvailabilityBody) -> AvailabilityInput:
    job_id = None
    if body.job is not None:
        upsert_job(db, JobInput(**body.job.model_dump()))
        job_id = body.job.id
    return AvailabilityInput(
        job_id=job_id,
        title=body.title,
        timezone=body.timezone,
        duration_minutes=body.duration_minutes,
        slot_interval_minutes=body.slot_interval_minutes,
        buffer_minutes=body.buffer_minutes,
        max_per_day=body.max_per_day,
        min_notice_minutes=body.min_notice_minutes,
        booking_window_days=body.booking_window_days,
        is_active=body.is_active,
        rules=[RuleInput(kind=r.kind, start=r.start, end=r.end, weekday=r.weekday, on_date=r.date) for r in body.rules],
        blocked=[(b.date, b.reason) for b in body.blocked_dates],
    )


def view(db: Session, av, now: datetime | None = None) -> dict:
    now = now or utcnow()
    job = db.get(Job, av.job_id) if av.job_id else None
    upcoming = generate_slots(db, av, now, now + timedelta(days=av.booking_window_days), now) if av.is_active else []
    booked = db.scalars(
        select(InterviewBooking).where(InterviewBooking.availability_id == av.id, InterviewBooking.status == BookingStatus.confirmed, InterviewBooking.starts_at >= now)
    ).all()
    return {
        "id": av.id,
        "job_id": av.job_id,
        "job_title": job.title if job else None,
        "title": av.title,
        "timezone": av.timezone,
        "duration_minutes": av.duration_minutes,
        "slot_interval_minutes": av.slot_interval_minutes,
        "buffer_minutes": av.buffer_minutes,
        "max_per_day": av.max_per_day,
        "min_notice_minutes": av.min_notice_minutes,
        "booking_window_days": av.booking_window_days,
        "is_active": av.is_active,
        "rules": describe_rules(av),
        "blocked_dates": [{"id": b.id, "date": b.blocked_on.isoformat(), "reason": b.reason} for b in av.blocked],
        "upcoming_slots": len(upcoming),
        "next_slot": iso(upcoming[0]) if upcoming else None,
        "upcoming_bookings": len(booked),
        "updated_at": iso(av.updated_at),
    }


@router.get("/availability")
def admin_list(db: DB):
    now = utcnow()
    return {
        "availability": [view(db, av, now) for av in list_availability(db)],
        "global_blocked_dates": [{"id": b.id, "date": b.blocked_on.isoformat(), "reason": b.reason} for b in global_blocked(db)],
    }


@router.get("/availability/{availability_id}")
def admin_get(availability_id: str, db: DB):
    try:
        return view(db, get_availability(db, availability_id))
    except BookingError as e:
        return err(e)


@router.post("/availability", status_code=201)
def admin_create(body: AvailabilityBody, db: DB):
    try:
        av = save_availability(db, to_input(db, body))
        db.commit()
    except BookingError as e:
        db.rollback()
        return err(e)
    log.info("availability created id=%s job=%s", av.id, av.job_id)
    return view(db, av)


@router.put("/availability/{availability_id}")
def admin_update(availability_id: str, body: AvailabilityBody, db: DB):
    try:
        av = get_availability(db, availability_id)
        save_availability(db, to_input(db, body), av)
        db.commit()
    except BookingError as e:
        db.rollback()
        return err(e)
    log.info("availability updated id=%s active=%s", availability_id, av.is_active)
    return view(db, av)


@router.delete("/availability/{availability_id}")
def admin_delete(availability_id: str, db: DB):
    try:
        delete_availability(db, get_availability(db, availability_id))
        db.commit()
    except BookingError as e:
        db.rollback()
        return err(e)
    return {"id": availability_id, "deleted": True}


@router.post("/blocked-dates", status_code=201)
def admin_block(body: GlobalBlockIn, db: DB):
    """Holiday that applies to every role."""
    try:
        b = add_global_block(db, body.date, body.reason)
        db.commit()
    except BookingError as e:
        db.rollback()
        return err(e)
    return {"id": b.id, "date": b.blocked_on.isoformat(), "reason": b.reason}


@router.delete("/blocked-dates/{block_id}")
def admin_unblock(block_id: str, db: DB):
    try:
        remove_global_block(db, block_id)
        db.commit()
    except BookingError as e:
        db.rollback()
        return err(e)
    return {"id": block_id, "deleted": True}

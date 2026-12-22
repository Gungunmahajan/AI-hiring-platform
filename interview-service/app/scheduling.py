"""Bookings: create / reschedule / cancel, on top of the availability engine (availability.py).

Double bookings are prevented four ways:
  1. the start time must be one the slot engine generates right now (rules, blocked dates, notice, window, buffer, per-day max);
  2. the availability row is locked (SELECT ... FOR UPDATE) while a booking is written, serialising bookers;
  3. a partial UNIQUE index on interview_slots (availability_id, starts_at) WHERE status='booked';
  4. a partial UNIQUE index on interview_bookings (availability_id, starts_at) WHERE status='confirmed'.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .availability import generate_slots, resolve_for_job, validate_timezone
from .config import Settings
from .db import utcnow
from .errors import BookingError
from .models import (
    BookingStatus,
    Candidate,
    Interview,
    InterviewAvailability,
    InterviewBooking,
    InterviewSlot,
    InterviewStatus,
    Job,
    JobDescription,
    Application,
)
from .reminders import cancel_reminders, plan_reminders
from .tokens import issue_join_token, revoke_tokens

log = logging.getLogger("interview.scheduling")

PHONE = re.compile(r"^\+?[0-9][0-9 ()\-]{5,24}$")
RESUME_EXT = {".pdf", ".docx", ".txt"}
RESUME_MIME = {".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".txt": "text/plain; charset=utf-8"}


# ---------------------------------------------------------------- inputs


@dataclass
class JobInput:
    id: str
    title: str
    team: str | None = None
    summary: str = ""
    responsibilities: list[str] | None = None
    required_skills: list[str] | None = None
    preferred_skills: list[str] | None = None
    experience_min: int | None = None
    experience_max: int | None = None
    employment_type: str | None = None
    config: dict | None = None


@dataclass
class ResumeInput:
    filename: str
    content: bytes
    text: str


# ---------------------------------------------------------------- jobs & candidates


def upsert_job(db: Session, data: JobInput) -> tuple[Job, JobDescription]:
    """Keeps the job and a versioned copy of its JD. Each interview references the exact JD version."""
    job = db.get(Job, data.id)
    if job is None:
        job = Job(id=data.id, title=data.title)
        db.add(job)
    job.title, job.team = data.title, data.team
    if data.employment_type:
        job.employment_type = data.employment_type
    if data.config is not None:
        job.config = data.config

    jd_fields = {
        "summary": data.summary or "",
        "responsibilities": list(data.responsibilities or []),
        "required_skills": list(data.required_skills or []),
        "preferred_skills": list(data.preferred_skills or []),
        "experience_min": data.experience_min,
        "experience_max": data.experience_max,
    }
    digest = hashlib.sha256(json.dumps({"title": data.title, **jd_fields}, sort_keys=True).encode()).hexdigest()
    jd = db.scalars(select(JobDescription).where(JobDescription.job_id == data.id, JobDescription.content_hash == digest)).first()
    if jd is None:
        full = "\n".join(
            [
                data.title,
                jd_fields["summary"],
                "Responsibilities:\n- " + "\n- ".join(jd_fields["responsibilities"]) if jd_fields["responsibilities"] else "",
                "Required skills: " + ", ".join(jd_fields["required_skills"]),
                "Preferred skills: " + ", ".join(jd_fields["preferred_skills"]),
            ]
        ).strip()
        jd = JobDescription(job_id=data.id, content_hash=digest, full_text=full, **jd_fields)
        db.add(jd)
    db.flush()
    return job, jd


def upsert_candidate(db: Session, name: str, email: str, phone: str | None) -> Candidate:
    email = email.strip().lower()
    cand = db.scalars(select(Candidate).where(Candidate.email == email)).first()
    if cand is None:
        cand = Candidate(email=email, full_name=name)
        db.add(cand)
    cand.full_name = name
    if phone:
        if not PHONE.fullmatch(phone):
            raise BookingError("invalid_phone", "Please enter a valid phone number, or leave it empty.")
        cand.phone = phone
    db.flush()
    return cand


def store_resume(settings: Settings, cand: Candidate, resume: ResumeInput) -> Path:
    ext = Path(resume.filename).suffix.lower()
    if ext not in RESUME_EXT:
        raise BookingError("invalid_resume", "Please upload your resume as PDF, DOCX or TXT.")
    if len(resume.content) > settings.resume_max_bytes:
        raise BookingError("invalid_resume", "The resume file is larger than 5 MB.")
    if len(resume.text.strip()) < 40:
        raise BookingError("invalid_resume", "We couldn't read text from this resume. Please upload a text-based PDF or DOCX.")
    rel = Path(cand.id) / f"{uuid.uuid4().hex}{ext}"
    path = Path(settings.resume_storage_dir) / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(resume.content)
    cand.resume_filename = Path(resume.filename).name[:255]
    cand.resume_path = rel.as_posix()
    cand.resume_text = resume.text[:100_000]
    cand.resume_data = resume.content
    cand.resume_mime = RESUME_MIME.get(ext, "application/octet-stream")
    cand.resume_uploaded_at = utcnow()
    return path


# ---------------------------------------------------------------- applications


def save_application(
    db: Session,
    settings: Settings,
    *,
    job: JobInput,
    name: str,
    email: str,
    phone: str | None,
    score: int | None,
    decision: str,
    resume: ResumeInput | None,
    score10: float | None = None,
    result: dict | None = None,
) -> Application:
    """Creates the application, or updates the candidate's existing one for the same job (no duplicates). Commits."""
    written: Path | None = None
    try:
        job_row, _ = upsert_job(db, job)
        cand = upsert_candidate(db, name, email, phone)
        if resume is not None:
            written = store_resume(settings, cand, resume)
        app = db.scalars(select(Application).where(Application.candidate_id == cand.id, Application.job_id == job_row.id)).first()
        if app is None:
            app = Application(candidate_id=cand.id, job_id=job_row.id)
            db.add(app)
        app.screening_score, app.screening_decision = score, decision
        app.score10, app.result = score10, result
        if not is_interview_stage(app.stage):
            app.stage = "screened"  # re-applying before any interview starts over
        db.commit()
    except BaseException:
        db.rollback()
        _discard(written)
        raise
    return app


def get_application(db: Session, application_id: str) -> Application:
    app = db.get(Application, application_id)
    if app is None:
        raise BookingError("not_found", "Application not found.", 404)
    return app


ROUND_KEY = re.compile(r"^(technical|hr|x[1-9][0-9]?)$")  # "x1" = Round 3, "x2" = Round 4 ... (HR's extra rounds)


def round_index(key: str) -> int:
    """Round number: technical = 1, hr = 2, x1 = 3, x2 = 4 ..."""
    if key == "technical":
        return 1
    if key == "hr":
        return 2
    if ROUND_KEY.fullmatch(key or ""):
        return int(key[1:]) + 2
    raise BookingError("invalid_request", "Unknown interview round.")


def extra_rounds(job: Job | None) -> list[dict]:
    xs = ((job.config or {}).get("extraRounds") if job is not None else None) or []
    return [x for x in xs if isinstance(x, dict)] if isinstance(xs, list) else []


def extra_cfg(job: Job | None, key: str) -> dict:
    """HR's settings of an extra round (config.extraRounds[n-1]) for key "xn"; {} for Round 1 / 2."""
    if not re.fullmatch(r"x[1-9][0-9]?", key or ""):
        return {}
    xs = extra_rounds(job)
    n = int(key[1:])
    return xs[n - 1] if n <= len(xs) else {}


def round_sequence(job: Job | None) -> list[str]:
    """The rounds this job runs, in order. Round 2 can be switched off; extra rounds follow."""
    seq = ["technical"]
    hr_on = ((((job.config or {}).get("rounds") or {}).get("hr") or {}).get("enabled") is not False) if job is not None else True
    if hr_on or not extra_rounds(job):  # without extras the service keeps its two-round behaviour
        seq.append("hr")
    seq += [f"x{i + 1}" for i in range(len(extra_rounds(job)))]
    return seq


def next_round(job: Job | None, key: str) -> str | None:
    seq = round_sequence(job)
    return seq[seq.index(key) + 1] if key in seq and seq.index(key) + 1 < len(seq) else None


def last_round(job: Job | None) -> str:
    return round_sequence(job)[-1]


def stage_invited(key: str) -> str:
    return f"r{round_index(key)}_invited"


def stage_booked(key: str) -> str:
    return f"r{round_index(key)}_booked"


def stage_done(key: str) -> str:
    return f"r{round_index(key)}_done"


def is_interview_stage(stage: str | None) -> bool:
    """r1_booked, r1_done, r2_invited, r2_booked ... r<n>_done: an interview round has been reached."""
    return bool(re.fullmatch(r"r[1-9][0-9]?_(booked|done|invited)", stage or "")) and stage != "r1_invited"


def round_of_stage(stage: str | None) -> str | None:
    m = re.fullmatch(r"r([1-9][0-9]?)_(?:booked|done|invited)", stage or "")
    if not m:
        return None
    n = int(m.group(1))
    return "technical" if n == 1 else "hr" if n == 2 else f"x{n - 2}"


ROUNDS = ("technical", "hr")  # the two built-in rounds; extra rounds are "x1", "x2" ... (see round_sequence)


def round_minutes(job: Job, round: str) -> int | None:
    """Interview length for a round, from HR input (jobs.config.rounds.<round>.minutes)."""
    try:
        cfg = job.config or {}
        fixed = int(cfg.get("slotMinutes") or 0)  # HR picked a fixed interview duration (Default settings / Round 1 criteria)
        if 5 <= fixed <= 180:
            return fixed
        m = int(((cfg.get("rounds") or {}).get(round) or extra_cfg(job, round)).get("minutes") or 0)
    except (TypeError, ValueError, AttributeError):
        return None
    return m if 5 <= m <= 180 else None


def check_round_allowed(app: Application, round: str) -> None:
    """Round 1 needs a shortlisted resume (score >= HR cutoff); a later round needs the invite for it (sent after the round before passed)."""
    if app.final_decision == "rejected":
        raise BookingError("not_eligible", "This application is closed.", 403)
    if round == "technical":
        if not (app.result or {}).get("shortlisted"):
            raise BookingError("not_eligible", "Your profile is under review. The hiring team will contact you.", 403)
    elif round == "hr":
        if app.stage not in ("r2_invited", "r2_booked"):
            raise BookingError("not_eligible", "The HR round opens after you clear the technical round.", 403)
    elif ROUND_KEY.fullmatch(round or ""):
        if round not in round_sequence(app.job):
            raise BookingError("invalid_request", "Unknown interview round.")
        if app.stage not in (stage_invited(round), stage_booked(round)):
            raise BookingError("not_eligible", "This round opens after you clear the previous round.", 403)
    else:
        raise BookingError("invalid_request", "Unknown interview round.")


def active_booking(db: Session, app: Application, round: str | None = None) -> InterviewBooking | None:
    """The confirmed booking for this application (for one round, or the latest of any round)."""
    q = select(InterviewBooking).where(
        InterviewBooking.candidate_id == app.candidate_id,
        InterviewBooking.job_id == app.job_id,
        InterviewBooking.status == BookingStatus.confirmed,
    )
    if round:
        q = q.where(InterviewBooking.round == round)
    return db.scalars(q.order_by(InterviewBooking.created_at.desc())).first()


# ---------------------------------------------------------------- slot claiming


def _claim_slot(db: Session, settings: Settings, job_id: str, at: datetime, now: datetime, ignore_booking: str | None = None) -> InterviewAvailability:
    """Checks (under a row lock) that `at` is genuinely bookable for this job and returns the availability."""
    if at < now:
        raise BookingError("invalid_slot", "That time is in the past.")
    av = resolve_for_job(db, job_id)
    if av is None:
        raise BookingError("not_open", "Interviews for this role are not open for booking right now.", 409)
    av = db.scalars(select(InterviewAvailability).where(InterviewAvailability.id == av.id).with_for_update().execution_options(populate_existing=True)).one()
    until = at + timedelta(seconds=1)
    if at in generate_slots(db, av, at, until, now, ignore_booking_id=ignore_booking):
        return av
    if at in generate_slots(db, av, at, until, now, respect_bookings=False):
        raise BookingError("slot_taken", "Sorry, that slot was just booked by someone else. Please pick another time.", 409)
    raise BookingError("invalid_slot", "That time isn't an available interview slot.")


def _reserve_slot(db: Session, booking: InterviewBooking) -> None:
    slot = db.scalars(select(InterviewSlot).where(InterviewSlot.booking_id == booking.id)).first()
    if slot is None:
        slot = InterviewSlot(booking_id=booking.id, availability_id=booking.availability_id, starts_at=booking.starts_at, ends_at=booking.ends_at)
        db.add(slot)
    slot.availability_id, slot.starts_at, slot.ends_at, slot.status = booking.availability_id, booking.starts_at, booking.ends_at, "booked"
    db.flush()  # the unique index rejects a double booking here


def _release_slot(db: Session, booking: InterviewBooking) -> None:
    slot = db.scalars(select(InterviewSlot).where(InterviewSlot.booking_id == booking.id)).first()
    if slot is not None:
        slot.status = "released"


# ---------------------------------------------------------------- bookings


def new_interview_id() -> str:
    return secrets.token_urlsafe(9)  # 12 URL-safe chars, also used for the LiveKit room name


def create_booking(
    db: Session,
    settings: Settings,
    *,
    job: JobInput,
    name: str,
    email: str,
    phone: str | None,
    starts_at: datetime,
    timezone: str,
    resume: ResumeInput | None,
    now: datetime | None = None,
    round: str = "technical",
    instant: bool = False,
) -> InterviewBooking:
    """Validates and saves a booking with its interview, join token and reminders. Commits."""
    now = now or utcnow()
    validate_timezone(timezone)
    written: Path | None = None
    try:
        job_row, jd = upsert_job(db, job)
        cand = upsert_candidate(db, name, email, phone)

        dup = db.scalars(
            select(InterviewBooking).where(
                InterviewBooking.candidate_id == cand.id,
                InterviewBooking.job_id == job_row.id,
                InterviewBooking.round == round,
                InterviewBooking.status == BookingStatus.confirmed,
            )
        ).first()
        if dup:
            raise BookingError("already_booked", "You already have an AI interview booked for this role. Check your email for the joining link.", 409)

        if resume is not None:
            written = store_resume(settings, cand, resume)
        elif not cand.resume_text:
            raise BookingError("resume_required", "Please upload your resume so the interview can be tailored to your experience.")

        if instant:
            # "Join now": the candidate starts immediately, so no calendar slot is claimed. The role must still be open for interviews.
            window = resolve_for_job(db, job_row.id)
            if window is None:
                raise BookingError("not_open", "Interviews for this role are not open for booking right now.", 409)
            starts_at = now.replace(microsecond=0)
        else:
            window = _claim_slot(db, settings, job_row.id, starts_at, now)
        duration = round_minutes(job_row, round) or window.duration_minutes

        iv = Interview(id=new_interview_id(), candidate_id=cand.id, job_id=job_row.id, job_description_id=jd.id, status=InterviewStatus.scheduled)
        db.add(iv)
        db.flush()
        booking = InterviewBooking(
            interview_id=iv.id,
            candidate_id=cand.id,
            job_id=job_row.id,
            availability_id=window.id,
            starts_at=starts_at,
            ends_at=starts_at + timedelta(minutes=duration),
            duration_minutes=duration,
            candidate_timezone=timezone,
            round=round,
            status=BookingStatus.confirmed,
            confirmation_email_next_at=now,
        )
        db.add(booking)
        db.flush()
        _reserve_slot(db, booking)
        issue_join_token(db, settings, booking)
        plan_reminders(db, settings, booking, now)
        db.commit()
    except IntegrityError as e:
        db.rollback()
        _discard(written)
        msg = str(e.orig).lower()
        if "email" in msg:  # two first-time bookings with the same email at the same instant
            raise BookingError("retry", "Please try again.", 409) from e
        if "candidate_job" in msg or "candidate_id, interview_bookings.job_id" in msg:
            raise BookingError("already_booked", "You already have an AI interview booked for this role.", 409) from e
        log.info("booking race lost at %s: %s", starts_at.isoformat(), e.orig)
        raise BookingError("slot_taken", "Sorry, that slot was just booked by someone else. Please pick another time.", 409) from e
    except BaseException:
        db.rollback()
        _discard(written)
        raise
    log.info("booking created interview=%s job=%s at=%s", booking.interview_id, booking.job_id, booking.starts_at.isoformat())
    return booking


def _discard(path: Path | None) -> None:
    if path is not None:
        path.unlink(missing_ok=True)


def get_booking(db: Session, interview_id: str) -> InterviewBooking:
    b = db.scalars(select(InterviewBooking).where(InterviewBooking.interview_id == interview_id)).first()
    if b is None:
        raise BookingError("not_found", "Booking not found.", 404)
    return b


MAX_RESCHEDULES = 1  # a candidate may move their interview only once


def reschedule_booking(
    db: Session, settings: Settings, interview_id: str, starts_at: datetime, timezone: str | None = None, now: datetime | None = None
) -> InterviewBooking:
    """Moves a booking: old join link revoked, old reminders cancelled, new ones planned. Commits."""
    now = now or utcnow()
    booking = get_booking(db, interview_id)
    if booking.status != BookingStatus.confirmed or booking.interview.status != InterviewStatus.scheduled:
        raise BookingError("not_reschedulable", "Only upcoming interviews can be rescheduled.", 409)
    if booking.rescheduled_count >= MAX_RESCHEDULES:
        raise BookingError("reschedule_limit", "You have already rescheduled this interview once. It can't be changed again.", 409)
    if timezone:
        booking.candidate_timezone = validate_timezone(timezone)
    try:
        window = _claim_slot(db, settings, booking.job_id, starts_at, now, ignore_booking=booking.id)
        booking.availability_id = window.id
        booking.starts_at = starts_at
        booking.duration_minutes = window.duration_minutes
        booking.ends_at = starts_at + timedelta(minutes=window.duration_minutes)
        booking.version += 1
        booking.rescheduled_count += 1
        _reserve_slot(db, booking)
        cancel_reminders(db, booking, "rescheduled")
        revoke_tokens(db, interview_id, "rescheduled")
        db.flush()
        issue_join_token(db, settings, booking)
        plan_reminders(db, settings, booking, now)
        # The candidate gets a fresh confirmation with the new time and link.
        booking.confirmation_email_status = "pending"
        booking.confirmation_email_attempts = 0
        booking.confirmation_email_next_at = now
        booking.confirmation_email_error = None
        db.commit()
    except IntegrityError as e:
        db.rollback()
        raise BookingError("slot_taken", "That slot was just booked. Please pick another time.", 409) from e
    except BaseException:
        db.rollback()
        raise
    log.info("booking rescheduled interview=%s at=%s v=%s", interview_id, starts_at.isoformat(), booking.version)
    return booking


def cancel_booking(db: Session, interview_id: str, reason: str | None) -> InterviewBooking:
    """Cancels: frees the slot, revokes the link, cancels reminders. Commits. Idempotent."""
    booking = get_booking(db, interview_id)
    if booking.status == BookingStatus.cancelled:
        return booking
    if booking.interview.status not in (InterviewStatus.scheduled,):
        raise BookingError("not_cancellable", f"This interview is {booking.interview.status} and can't be cancelled.", 409)
    booking.status = BookingStatus.cancelled
    booking.cancelled_at = utcnow()
    booking.cancel_reason = (reason or "")[:255] or None
    booking.interview.status = InterviewStatus.cancelled
    cancel_reminders(db, booking, "cancelled")
    _release_slot(db, booking)
    revoke_tokens(db, interview_id, "cancelled")
    db.commit()
    log.info("booking cancelled interview=%s", interview_id)
    return booking


def list_bookings(db: Session, frm: datetime | None = None, limit: int = 200) -> list[InterviewBooking]:
    q = select(InterviewBooking)
    if frm is not None:
        q = q.where(InterviewBooking.starts_at >= frm)
    return list(db.scalars(q.order_by(InterviewBooking.starts_at).limit(limit)))


def expire_unjoined(db: Session, settings: Settings, now: datetime | None = None) -> int:
    """Marks scheduled interviews whose join window has closed as expired (no-show)."""
    now = now or utcnow()
    cutoff = now - timedelta(minutes=settings.join_late_minutes)
    rows = db.scalars(
        select(Interview).join(InterviewBooking).where(
            and_(Interview.status == InterviewStatus.scheduled, InterviewBooking.status == BookingStatus.confirmed, InterviewBooking.starts_at <= cutoff)
        )
    ).all()
    for iv in rows:
        iv.status = InterviewStatus.expired
        iv.end_reason = "Candidate did not join"
    return len(rows)

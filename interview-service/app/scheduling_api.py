"""Scheduling, booking, join-link and interview-lifecycle API (server-to-server, X-Internal-Key)."""

from __future__ import annotations

import base64
import binascii
import logging
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse, Response
from pydantic import AfterValidator, BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .db import get_db, utcnow
from .livekit_rooms import INTERVIEW_ID
from .availability import bookable_range, describe_rules, generate_slots, resolve_for_job
from .errors import BookingError
from .models import Application, BookingStatus, Interview, InterviewBooking, InterviewStatus, InterviewToken, Job, JobDescription, SecurityEvent
from .emailer import EmailError, extra_round_invite_email, interview_completed_email, result_email, round2_invite_email, round_name, send_email
from .models import EmailLog
from .notifications import deliver_cancellation, deliver_confirmation
from .scheduling import (
    ROUND_KEY,
    ROUNDS,
    JobInput,
    ResumeInput,
    active_booking,
    check_round_allowed,
    cancel_booking,
    create_booking,
    get_application,
    get_booking,
    list_bookings,
    reschedule_booking,
    extra_cfg,
    round_index,
    is_interview_stage,
    last_round,
    next_round,
    round_of_stage,
    round_sequence,
    save_application,
    stage_booked,
    stage_done,
    stage_invited,
)
from .security import Internal
from .tokens import JoinStatus, active_token, check_join, hash_token, join_url

log = logging.getLogger("interview.scheduling.api")

router = APIRouter(dependencies=[Internal])

DB = Annotated[Session, Depends(get_db)]
Cfg = Annotated[Settings, Depends(get_settings)]


def _aware(v: datetime) -> datetime:
    if v.tzinfo is None:
        raise ValueError("datetime must include a time zone (e.g. 2026-12-08T04:30:00Z)")
    return v


AwareDT = Annotated[datetime, AfterValidator(_aware)]
InterviewId = Annotated[str, Field(pattern=INTERVIEW_ID.pattern)]


def iso(d: datetime | None) -> str | None:
    return d.isoformat().replace("+00:00", "Z") if d else None


def error(e: BookingError) -> JSONResponse:
    return JSONResponse(status_code=e.status, content={"detail": e.message, "code": e.code})


# ---------------------------------------------------------------- schemas


class JobIn(BaseModel):
    id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
    title: Annotated[str, Field(min_length=2, max_length=160)]
    team: str | None = None
    summary: Annotated[str, Field(max_length=5000)] = ""
    responsibilities: list[Annotated[str, Field(max_length=500)]] = []
    required_skills: list[Annotated[str, Field(max_length=80)]] = []
    preferred_skills: list[Annotated[str, Field(max_length=80)]] = []
    experience_min: int | None = None
    experience_max: int | None = None
    employment_type: Annotated[str | None, Field(max_length=32)] = None
    config: dict | None = None  # HR input (only sent by the HR positions page)


class ResumeIn(BaseModel):
    filename: Annotated[str, Field(min_length=1, max_length=255)]
    content_base64: str
    text: Annotated[str, Field(max_length=200_000)]


class ApplicationIn(BaseModel):
    job: JobIn
    name: Annotated[str, Field(min_length=2, max_length=80)]
    email: EmailStr
    phone: Annotated[str | None, Field(max_length=32)] = None
    score: Annotated[int | None, Field(ge=0, le=100)] = None  # None: the form did not screen a resume
    decision: Literal["proceed", "review", "not_matched"]
    resume: ResumeIn | None = None
    score10: Annotated[float | None, Field(ge=0, le=10)] = None
    result: dict | None = None  # breakdown + shortlisted flag (cutoff from HR input)


class BookingIn(BaseModel):
    application_id: Annotated[str | None, Field(pattern=r"^[0-9a-f]{32}$")] = None  # when set, name/email come from the application
    job: JobIn
    name: Annotated[str | None, Field(min_length=2, max_length=80)] = None  # required unless application_id is given
    email: EmailStr | None = None
    phone: Annotated[str | None, Field(max_length=32)] = None
    starts_at: AwareDT
    timezone: Annotated[str, Field(min_length=1, max_length=64)]
    resume: ResumeIn | None = None
    round: Annotated[str, Field(pattern=ROUND_KEY.pattern)] = "technical"  # "technical", "hr" or an extra round "x1" (Round 3), "x2" ...
    instant: bool = False  # "Join now": start immediately instead of a calendar slot


class RescheduleIn(BaseModel):
    starts_at: AwareDT
    timezone: str | None = None


class CancelIn(BaseModel):
    reason: Annotated[str | None, Field(max_length=255)] = None
    notify: bool = True


class JoinIn(BaseModel):
    interview_id: Annotated[str, Field(max_length=64)]
    token: Annotated[str, Field(max_length=128)]
    ip: Annotated[str | None, Field(max_length=64)] = None
    user_agent: Annotated[str | None, Field(max_length=255)] = None
    record_use: bool = False  # true when the candidate actually proceeds into the room


class LifecycleIn(BaseModel):
    interview_id: InterviewId


class EndIn(LifecycleIn):
    status: Literal["completed", "terminated"]
    reason: Annotated[str | None, Field(max_length=255)] = None
    score10: Annotated[float | None, Field(ge=0, le=10)] = None  # AI interview score, saved on the application


class AdvanceIn(BaseModel):
    schedule_url: Annotated[str, Field(min_length=8, max_length=600)]  # signed link to the HR-round schedule page
    delay_hours: Annotated[int, Field(ge=0, le=24 * 14)] = 0  # 0 = send the Round 2 mail now; 24 = tomorrow


class DecisionIn(BaseModel):
    decision: Literal["selected", "rejected"]


class JobConfigIn(BaseModel):
    job: JobIn
    status: Literal["open", "closed"] = "open"
    company_id: str | None = None


class SecurityEventIn(BaseModel):
    event_type: Annotated[str, Field(max_length=48)]
    severity: Literal["info", "warning", "critical"] = "info"
    detail: Annotated[str | None, Field(max_length=500)] = None


def booking_view(b: InterviewBooking) -> dict:
    return {
        "interview_id": b.interview_id,
        "booking_id": b.id,
        "status": b.status,
        "interview_status": b.interview.status,
        "starts_at": iso(b.starts_at),
        "ends_at": iso(b.ends_at),
        "duration_minutes": b.duration_minutes,
        "timezone": b.candidate_timezone,
        "round": b.round,
        "job_id": b.job_id,
        "job_title": b.job.title,
        "candidate_name": b.candidate.full_name,
        "candidate_email": b.candidate.email,
        "candidate_phone": b.candidate.phone,
        "has_resume": bool(b.candidate.resume_text),
        "version": b.version,
        "rescheduled_count": b.rescheduled_count,
        "email_status": b.confirmation_email_status,
        "email_error": b.confirmation_email_error,
        "reminders": [{"offset_minutes": r.offset_minutes, "send_at": iso(r.send_at), "status": r.status} for r in b.reminders if r.booking_version == b.version],
        "created_at": iso(b.created_at),
    }


# ---------------------------------------------------------------- slots & bookings


def _public_availability(av) -> dict:
    return {
        "id": av.id,
        "job_id": av.job_id,
        "title": av.title,
        "timezone": av.timezone,
        "duration_minutes": av.duration_minutes,
        "slot_interval_minutes": av.slot_interval_minutes,
        "buffer_minutes": av.buffer_minutes,
        "min_notice_minutes": av.min_notice_minutes,
        "booking_window_days": av.booking_window_days,
        "weekly": [r for r in describe_rules(av) if r["kind"] == "weekly"],
    }


@router.get("/api/scheduling/availability")
def get_public_availability(db: DB, job_id: Annotated[str | None, Query(max_length=64)] = None):
    """What is on offer for a role (read from the database): duration, time zone and weekly hours."""
    av = resolve_for_job(db, job_id)
    return {"job_id": job_id, "open": av is not None, "availability": _public_availability(av) if av else None}


@router.get("/api/scheduling/available-slots")
def get_available_slots(
    db: DB,
    job_id: Annotated[str | None, Query(max_length=64)] = None,
    frm: Annotated[datetime | None, Query(alias="from")] = None,
    to: datetime | None = None,
):
    """Genuinely bookable start times (UTC) for a role in [from, to), generated from the recruiter's rules."""
    now = utcnow()
    av = resolve_for_job(db, job_id)
    frm = frm or now
    if frm.tzinfo is None or (to is not None and to.tzinfo is None):
        raise HTTPException(400, "dates must include a time zone")
    if av is None:
        return {"open": False, "duration_minutes": None, "timezone": None, "bookable_from": None, "bookable_until": None, "slots": []}
    earliest, latest = bookable_range(av, now)
    to = to or latest
    if to <= frm or to - frm > timedelta(days=45):
        raise HTTPException(400, "invalid date range")
    slots = generate_slots(db, av, frm, to, now)
    return {
        "open": True,
        "duration_minutes": av.duration_minutes,
        "timezone": av.timezone,
        "bookable_from": iso(earliest),
        "bookable_until": iso(latest),
        "slots": [{"starts_at": iso(t), "duration_minutes": av.duration_minutes} for t in slots],
    }


def job_view(db: Session, job_id: str) -> dict | None:
    job = db.get(Job, job_id)
    if job is None:
        return None
    jd = db.scalars(select(JobDescription).where(JobDescription.job_id == job_id).order_by(JobDescription.created_at.desc())).first()
    return {
        "id": job.id,
        "title": job.title,
        "team": job.team,
        "employment_type": job.employment_type,
        "summary": jd.summary if jd else "",
        "responsibilities": list(jd.responsibilities) if jd else [],
        "required_skills": list(jd.required_skills) if jd else [],
        "preferred_skills": list(jd.preferred_skills) if jd else [],
        "experience_min": jd.experience_min if jd else None,
        "experience_max": jd.experience_max if jd else None,
        "status": job.status,
        "config": job.config,
        "company_id": job.company_id,
        "company_name": job.company.name if job.company_id and job.company else None,
    }


@router.get("/api/jobs")
def list_jobs(db: DB, all: bool = False, company_id: str | None = None):
    """Positions created by HR (only those with HR input). all=true also lists closed ones."""
    q = select(Job).where(Job.config.is_not(None)).order_by(Job.created_at.desc())
    if not all:
        q = q.where(Job.status == "open")
    if company_id:
        q = q.where(Job.company_id == company_id)
    return [job_view(db, j.id) for j in db.scalars(q).all()]


@router.put("/api/hr/jobs/{job_id}")
def put_job_config(job_id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")], body: JobConfigIn, db: DB):
    """Saves the HR input form: job + JD (versioned) + config JSON (cutoff, rounds, timings)."""
    if body.job.id != job_id:
        return error(BookingError("invalid_request", "Job id mismatch."))
    from .scheduling import upsert_job
    job, _ = upsert_job(db, JobInput(**body.job.model_dump()))
    job.status = body.status
    if body.company_id:
        if job.company_id and job.company_id != body.company_id:
            return error(BookingError("not_found", "Job not found.", 404))  # another company's job
        job.company_id = body.company_id
    db.commit()
    return job_view(db, job_id)


@router.get("/api/jobs/{job_id}")
def get_job_details(job_id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")], db: DB):
    view = job_view(db, job_id)
    return view if view is not None else error(BookingError("not_found", "Job not found.", 404))


def _booking_brief(b: InterviewBooking | None) -> dict | None:
    if b is None:
        return None
    return {
        "interview_id": b.interview_id,
        "starts_at": iso(b.starts_at),
        "ends_at": iso(b.ends_at),
        "duration_minutes": b.duration_minutes,
        "timezone": b.candidate_timezone,
        "round": b.round,
        "interview_status": b.interview.status,
        "rescheduled_count": b.rescheduled_count,
    }


def _rounds(db: Session, app: Application) -> dict:
    keys = list(ROUNDS) + [r for r in round_sequence(app.job) if r not in ROUNDS]
    return {r: _booking_brief(active_booking(db, app, r)) for r in keys}


def application_view(db: Session, app: Application) -> dict:
    b = active_booking(db, app)
    return {
        "score10": app.score10,
        "result": app.result,
        "stage": app.stage,
        "round_scores": app.round_scores or {},
        "final_decision": app.final_decision,
        "result_mail": {"status": app.result_mail_status, "at": iso(app.result_mail_at)},
        "rounds": _rounds(db, app),
        "candidate": {"name": app.candidate.full_name, "email": app.candidate.email},
        "id": app.id,
        "job_id": app.job_id,
        "job": job_view(db, app.job_id),
        "submitted_at": iso(app.created_at),
        "screening_score": app.screening_score,
        "screening_decision": app.screening_decision,
        "booking": {
            "interview_id": b.interview_id,
            "starts_at": iso(b.starts_at),
            "ends_at": iso(b.ends_at),
            "duration_minutes": b.duration_minutes,
            "timezone": b.candidate_timezone,
        } if b else None,
    }


def _send_booking_mails_later(settings, booking_id: str) -> None:
    """Confirmation + HR notice in a background thread with its own database session (the request session closes first)."""
    import logging
    import threading

    from .db import session_scope

    def run() -> None:
        try:
            with session_scope() as s:
                b = s.get(InterviewBooking, booking_id)
                if b is not None:
                    deliver_confirmation(s, settings, b)
                    _tell_hr_booking(s, settings, b, rescheduled=False)
        except Exception:  # the beat loop retries an unsent confirmation
            logging.getLogger(__name__).exception("booking mails failed")

    threading.Thread(target=run, daemon=True).start()


def _tell_hr_booking(db, settings, b: InterviewBooking, rescheduled: bool) -> None:
    from .emailer import format_when
    from .hr_notify import notify_company_hr
    date, times, _zone = format_when(b)
    rn = round_name(b.job, b.round)
    what = "rescheduled" if rescheduled else "scheduled"
    notify_company_hr(
        db, settings, b.job_id,
        f"Interview {what}: {b.candidate.full_name} for {b.job.title}",
        f"{b.candidate.full_name} {what} the {rn} interview for the {b.job.title} role.",
        [("Candidate", b.candidate.full_name), ("Role", b.job.title), ("Round", rn), ("Date", date), ("Time", times)],
        "/hr/interviews", "Open interviews",
    )


@router.post("/api/applications", status_code=201)
def post_application(body: ApplicationIn, db: DB, settings: Cfg):
    resume = None
    if body.resume is not None:
        try:
            content = base64.b64decode(body.resume.content_base64, validate=True)
        except (binascii.Error, ValueError):
            return error(BookingError("invalid_resume", "The resume upload was corrupted. Please try again."))
        resume = ResumeInput(filename=body.resume.filename, content=content, text=body.resume.text)
    try:
        app = save_application(
            db, settings, job=JobInput(**body.job.model_dump()), name=body.name.strip(), email=str(body.email),
            phone=(body.phone or "").strip() or None, score=body.score, decision=body.decision, resume=resume,
            score10=body.score10, result=body.result,
        )
    except BookingError as e:
        return error(e)
    from .hr_notify import notify_company_hr
    notify_company_hr(
        db, settings, app.job_id,
        f"New application: {app.candidate.full_name} for {app.job.title}",
        f"{app.candidate.full_name} applied for the {app.job.title} role.",
        [
            ("Candidate", app.candidate.full_name), ("Email", app.candidate.email), ("Phone", app.candidate.phone or "n/a"),
            ("Role", app.job.title), ("Resume uploaded", "Yes" if app.candidate.resume_filename else "No"),
            ("Resume score", f"{app.score10}/10" if app.score10 is not None else (f"{app.screening_score}/10" if app.screening_score is not None else "n/a")),
            ("Screening result", {"proceed": "Shortlisted: can schedule the interview", "review": "Needs HR review", "not_matched": "Not shortlisted"}.get(str(app.screening_decision), "Pending")),
            ("Next step", "The candidate will pick an interview slot" if str(app.screening_decision) == "proceed" else "Waiting for your decision" if str(app.screening_decision) == "review" else "None"),
        ],
        "/hr/applicants", "Open applicants",
    )
    return application_view(db, app)


@router.get("/api/applications")
def list_all_applications(db: DB, limit: Annotated[int, Query(ge=1, le=500)] = 200, company_id: str | None = None):
    """Newest first: who applied, for which job, the resume-screening result and the interview booking (HR dashboard)."""
    q = select(Application).order_by(Application.created_at.desc()).limit(limit)
    if company_id:
        q = q.join(Job, Job.id == Application.job_id).where(Job.company_id == company_id)
    rows = db.scalars(q).all()
    out = []
    for a in rows:
        b = active_booking(db, a)
        out.append({
            "id": a.id,
            "submitted_at": iso(a.created_at),
            "candidate": {"name": a.candidate.full_name, "email": a.candidate.email, "phone": a.candidate.phone, "resume_filename": a.candidate.resume_filename, "has_resume": bool(a.candidate.resume_mime)},
            "job": {"id": a.job_id, "title": a.job.title},
            "screening_score": a.screening_score,
            "screening_decision": a.screening_decision,
            "booking": {"interview_id": b.interview_id, "starts_at": iso(b.starts_at)} if b else None,
            "score10": a.score10,
            "result": a.result,
            "stage": a.stage,
            "round_scores": a.round_scores or {},
            "final_decision": a.final_decision,
            "rounds": _rounds(db, a),
        })
    return out


def _advance_target(app: Application) -> tuple[str, str | None, bool]:
    """(round just finished, round to invite, already invited) for an application in a "done" or "invited" stage."""
    stage = app.stage or ""
    cur = round_of_stage(stage)
    if cur is None or not (stage.endswith("_done") or stage.endswith("_invited")):
        return "", None, False
    if stage.endswith("_done"):
        return cur, next_round(app.job, cur), False
    seq = round_sequence(app.job)  # "<n>_invited": the round before it in this job's flow is the one that finished
    i = seq.index(cur) if cur in seq else 0
    return (seq[i - 1] if i > 0 else "technical"), cur, True


@router.post("/api/applications/{application_id}/advance")
def advance_to_hr_round(application_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")], body: AdvanceIn, db: DB, settings: Cfg):
    """Invites the candidate to the next round (Round 2, or Round 3+ that HR added): sets the stage and emails the schedule link. Safe to call twice."""
    try:
        app = get_application(db, application_id)
    except BookingError as e:
        return error(e)
    cur, nxt, already = _advance_target(app)
    if nxt is None:
        return error(BookingError("not_ready", "The previous round is not finished yet.", 409))
    if not already and body.delay_hours > 0:
        # Not yet: the invite (and the move to the next round) goes out later, see send_due_round2_invites().
        if app.r2_invite_at is None:
            app.r2_invite_at = utcnow() + timedelta(hours=body.delay_hours)
            app.r2_invite_url = body.schedule_url
            db.commit()
        return application_view(db, app)
    app.r2_invite_at = None
    app.r2_invite_url = None
    if not already:
        _send_round_invite(db, settings, app, body.schedule_url, cur, nxt)
    else:
        db.commit()
    return application_view(db, app)


def _send_round_invite(db: Session, settings: Settings, app: Application, schedule_url: str, cur: str, nxt: str) -> None:
    """Moves the application to the next round and emails the candidate the schedule link."""
    app.stage = stage_invited(nxt)
    db.commit()
    prev = active_booking(db, app, cur)
    if nxt == "hr":
        mail = round2_invite_email(settings, app.candidate.email, app.candidate.full_name, app.job.title, schedule_url)
        kind = "round2_invite"
    else:
        mail = extra_round_invite_email(settings, app.candidate.email, app.candidate.full_name, app.job.title, schedule_url, round_name(app.job, cur), round_name(app.job, nxt))
        kind = f"round{round_index(nxt)}_invite"
    try:
        mid = send_email(settings, mail)
        db.add(EmailLog(interview_id=prev.interview_id if prev else None, kind=kind, to_email=mail.to, subject=mail.subject, status="sent", message_id=mid))
    except EmailError as e:
        db.add(EmailLog(interview_id=prev.interview_id if prev else None, kind=kind, to_email=mail.to, subject=mail.subject, status="failed", error=str(e)[:500]))
    db.commit()


def send_due_round2_invites(db: Session, settings: Settings) -> int:
    """Sends the next-round invite mails whose time has come (e.g. 1 day after the round before). HR may have decided in the meantime: those are skipped."""
    rows = db.scalars(select(Application).where(Application.stage.like("r%\\_done", escape="\\"), Application.r2_invite_at.is_not(None), Application.r2_invite_at <= utcnow())).all()
    sent = 0
    for app in rows:
        url, app.r2_invite_at, app.r2_invite_url = app.r2_invite_url, None, None
        cur, nxt, _ = _advance_target(app)
        if app.final_decision or not url or nxt is None:
            db.commit()
            continue
        _send_round_invite(db, settings, app, url, cur, nxt)
        sent += 1
    return sent


@router.post("/api/applications/{application_id}/shortlist")
def post_shortlist(application_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")], db: DB):
    """HR moves an 'HR review' resume to shortlisted, so the candidate can book Round 1."""
    try:
        app = get_application(db, application_id)
    except BookingError as e:
        return error(e)
    app.result = {**(app.result or {}), "shortlisted": True, "band": "shortlisted", "by_hr": True}
    app.screening_decision = "proceed"
    db.commit()
    return application_view(db, app)


@router.post("/api/applications/{application_id}/decision")
def post_decision(application_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")], body: DecisionIn, db: DB):
    """HR's final decision (Select / Reject) from the applicants dashboard."""
    try:
        app = get_application(db, application_id)
    except BookingError as e:
        return error(e)
    app.final_decision = body.decision
    if app.result_mail_status != "sent":  # the mail has not gone yet: (re)schedule it for the decision HR has now
        app.result_mail_status = "pending"
        app.result_mail_at = utcnow() + timedelta(hours=_result_delay_hours(app.job))
    db.commit()
    return application_view(db, app)


def _result_delay_hours(job: Job) -> int:
    """HR's "send the result after N days": the setting of the LAST round (Round 2 unless it is off or HR added extra rounds);
    2 days when HR has not set it. 0 = at once."""
    last = last_round(job)
    rounds = (job.config or {}).get("rounds") or {}
    cfg = rounds.get(last) or extra_cfg(job, last)
    days = cfg.get("resultDelayDays")
    if days is None:  # an extra round has no such field (yet): use the Round 2 setting, then Round 1's
        days = (rounds.get("hr") or {}).get("resultDelayDays", (rounds.get("technical") or {}).get("resultDelayDays"))
    return _days_to_hours(days, 48)


def _result_note(job: Job) -> str:
    hours = _result_delay_hours(job)
    if hours <= 0:
        return ""
    when = f"{hours // 24} day{'s' if hours // 24 != 1 else ''}" if hours % 24 == 0 else f"{hours} hours"
    return f"You will receive your result by email within {when}."


def send_due_result_mails(db: Session, settings: Settings) -> int:
    """Sends the final result mail (selected / not selected) whose time has come. Each application is sent at most once."""
    rows = db.scalars(select(Application).where(Application.result_mail_status == "pending", Application.result_mail_at.is_not(None), Application.result_mail_at <= utcnow())).all()
    sent = 0
    for app in rows:
        if app.final_decision not in ("selected", "rejected"):
            app.result_mail_status, app.result_mail_at = None, None
            db.commit()
            continue
        app.result_mail_status = "sending"  # claimed before the SMTP call: a crash can never cause a second mail
        db.commit()
        job = app.job
        company = (job.company.name if job.company_id and job.company else "") or settings.company_name
        phone = str(((job.config or {}).get("hrPhone")) or "")
        mail = result_email(settings, app.candidate.email, app.candidate.full_name, job.title, company, app.final_decision == "selected", phone)
        last = active_booking(db, app, last_round(app.job)) or active_booking(db, app)
        try:
            mid = send_email(settings, mail)
            db.add(EmailLog(interview_id=last.interview_id if last else None, kind="result_" + app.final_decision, to_email=mail.to, subject=mail.subject, status="sent", message_id=mid))
            app.result_mail_status = "sent"
            sent += 1
        except EmailError as e:
            db.add(EmailLog(interview_id=last.interview_id if last else None, kind="result_" + app.final_decision, to_email=mail.to, subject=mail.subject, status="failed", error=str(e)[:500]))
            app.result_mail_status = "failed"
        db.commit()
    return sent


@router.get("/api/applications/{application_id}/resume")
def download_resume(application_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")], db: DB, as_text: bool = False, company_id: str | None = None):
    """The resume as uploaded (PDF/DOCX/TXT), or its extracted text with ?as_text=true. For the HR dashboard."""
    try:
        app_row = get_application(db, application_id)
        cand = app_row.candidate
    except BookingError as e:
        return error(e)
    if company_id and app_row.job.company_id != company_id:
        return JSONResponse({"detail": "Not found."}, status_code=404)  # another company's applicant
    if as_text:
        return Response((cand.resume_text or "").encode("utf-8"), media_type="text/plain; charset=utf-8")
    if not cand.resume_data:
        return JSONResponse({"detail": "No resume file stored for this candidate."}, status_code=404)
    name = (cand.resume_filename or "resume").replace('"', "")
    return Response(cand.resume_data, media_type=cand.resume_mime or "application/octet-stream", headers={"Content-Disposition": f'inline; filename="{name}"'})


@router.get("/api/applications/{application_id}")
def get_one_application(application_id: Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")], db: DB):
    try:
        return application_view(db, get_application(db, application_id))
    except BookingError as e:
        return error(e)


@router.post("/api/scheduling/bookings", status_code=201)
def post_booking(body: BookingIn, db: DB, settings: Cfg):
    name, email_addr, phone = (body.name or "").strip(), str(body.email or ""), (body.phone or "").strip() or None
    if not body.application_id and not (name and email_addr):
        return error(BookingError("invalid_request", "Name and email are required."))
    if body.application_id:
        # Who is booking, and for which job, comes from the stored application - never from the request body.
        try:
            app = get_application(db, body.application_id)
        except BookingError as e:
            return error(e)
        if app.job_id != body.job.id:
            return error(BookingError("application_mismatch", "This application is for a different job.", 409))
        try:
            check_round_allowed(app, body.round)  # cutoff / round gate is enforced here, not only in the UI
        except BookingError as e:
            return error(e)
        name, email_addr, phone = app.candidate.full_name, app.candidate.email, app.candidate.phone
    elif body.round != "technical":
        return error(BookingError("not_eligible", "The HR round needs an application.", 403))
    resume = None
    if body.resume is not None:
        try:
            content = base64.b64decode(body.resume.content_base64, validate=True)
        except (binascii.Error, ValueError):
            return error(BookingError("invalid_resume", "The resume upload was corrupted. Please try again."))
        resume = ResumeInput(filename=body.resume.filename, content=content, text=body.resume.text)
    try:
        b = create_booking(
            db, settings, job=JobInput(**body.job.model_dump()), name=name, email=email_addr,
            phone=phone, starts_at=body.starts_at, timezone=body.timezone, resume=resume, round=body.round, instant=body.instant,
        )
    except BookingError as e:
        return error(e)
    if body.application_id:
        app.stage = stage_booked(body.round)
        db.commit()
    # The booking is saved. Send the confirmation now; if SMTP fails, the beat loop retries it.
    if body.instant:
        # "Join now": the candidate is waiting to enter, so the emails (slow SMTP) go out in the background.
        _send_booking_mails_later(settings, b.id)
    else:
        deliver_confirmation(db, settings, b)
        _tell_hr_booking(db, settings, b, rescheduled=False)
    db.refresh(b)
    view = booking_view(b)
    # The booking holder also gets the joining link right away (it is the same link the confirmation email carries).
    tok = active_token(db, b.interview_id)
    if tok is not None:
        view["join_url"] = join_url(settings, tok)
    return view


@router.get("/api/scheduling/bookings")
def get_bookings(db: DB, frm: Annotated[datetime | None, Query(alias="from")] = None, limit: Annotated[int, Query(ge=1, le=500)] = 200):
    return [booking_view(b) for b in list_bookings(db, frm, limit)]


@router.get("/api/scheduling/bookings/{interview_id}")
def get_one_booking(interview_id: str, db: DB):
    try:
        return booking_view(get_booking(db, interview_id))
    except BookingError as e:
        return error(e)


@router.get("/api/scheduling/bookings/{interview_id}/application")
def booking_application(interview_id: str, db: DB):
    """The application a booking belongs to (the web app opens the booking page from it)."""
    try:
        b = get_booking(db, interview_id)
    except BookingError as e:
        return error(e)
    app = db.scalars(select(Application).where(Application.candidate_id == b.candidate_id, Application.job_id == b.job_id)).first()
    if app is None:
        return error(BookingError("not_found", "No application found for this interview.", 404))
    return {"application_id": app.id}


@router.post("/api/scheduling/bookings/{interview_id}/reschedule")
def post_reschedule(interview_id: str, body: RescheduleIn, db: DB, settings: Cfg):
    try:
        b = reschedule_booking(db, settings, interview_id, body.starts_at, body.timezone)
    except BookingError as e:
        return error(e)
    deliver_confirmation(db, settings, b)
    _tell_hr_booking(db, settings, b, rescheduled=True)
    db.refresh(b)
    view = booking_view(b)
    tok = active_token(db, b.interview_id)
    if tok is not None:
        view["join_url"] = join_url(settings, tok)
    return view


@router.post("/api/scheduling/bookings/{interview_id}/cancel")
def post_cancel(interview_id: str, body: CancelIn, db: DB, settings: Cfg):
    try:
        b = get_booking(db, interview_id)
        already = b.status == BookingStatus.cancelled
        b = cancel_booking(db, interview_id, body.reason)
    except BookingError as e:
        return error(e)
    if body.notify and not already:
        deliver_cancellation(db, settings, b)
    return booking_view(b)


# ---------------------------------------------------------------- joining


def _log_security(db: Session, interview_id: str | None, event: str, severity: str, body: JoinIn, detail: str | None = None):
    db.add(SecurityEvent(interview_id=interview_id, event_type=event, severity=severity, detail=detail, ip_address=body.ip, user_agent=body.user_agent))


@router.post("/api/join/validate")
def validate_join(body: JoinIn, db: DB, settings: Cfg):
    """Checks a join link. Returns only what the candidate needs; unknown links get a bare 'invalid'."""
    ok_id = bool(INTERVIEW_ID.fullmatch(body.interview_id))
    res = check_join(db, settings, body.interview_id, body.token) if ok_id else None
    if res is None or res.status == JoinStatus.invalid:
        # Only attach to a real interview row; a guessed id must not create noise on someone else's record.
        _log_security(db, None, "join_invalid_link", "warning", body, f"interview_id={body.interview_id[:64]}")
        db.commit()
        return {"status": JoinStatus.invalid}

    iv, b = res.interview, res.booking
    if res.status in (JoinStatus.revoked, JoinStatus.expired, JoinStatus.cancelled):
        _log_security(db, iv.id, f"join_{res.status}", "info", body)
    if res.status == JoinStatus.ok and body.record_use:
        tok = db.scalars(select(InterviewToken).where(InterviewToken.token_hash == hash_token(body.token))).first()
        tok.last_used_at = utcnow()
        tok.use_count += 1
        _log_security(db, iv.id, "join_link_used", "info", body)
    db.commit()
    return {
        "status": res.status,
        "interview": {
            "id": iv.id,
            "status": iv.status,
            "job_id": b.job_id,
            "job_title": b.job.title,
            "candidate_name": b.candidate.full_name,
            "candidate_email": b.candidate.email,
            "starts_at": iso(b.starts_at),
            "ends_at": iso(b.ends_at),
            "duration_minutes": b.duration_minutes,
            "timezone": b.candidate_timezone,
            "round": b.round,
        },
        "opens_at": iso(res.opens_at),
        "closes_at": iso(res.closes_at),
        "server_time": iso(utcnow()),
    }


# ---------------------------------------------------------------- interview lifecycle (called by the room)


@router.post("/api/interviews/mark-started")
def mark_started(body: LifecycleIn, db: DB, settings: Cfg):
    """The room calls this before locking itself to a browser. Refuses cancelled / out-of-window interviews."""
    try:
        b = get_booking(db, body.interview_id)
    except BookingError as e:
        return error(e)
    iv = db.scalars(
        select(Interview).where(Interview.id == body.interview_id).with_for_update().execution_options(populate_existing=True)
    ).one()
    now = utcnow()
    opens = b.starts_at - timedelta(minutes=settings.join_early_minutes)
    closes = b.starts_at + timedelta(minutes=settings.join_late_minutes)
    if b.status != BookingStatus.confirmed or iv.status == InterviewStatus.cancelled:
        code, msg, st = "cancelled", "This interview was cancelled.", 409
    elif iv.status != InterviewStatus.scheduled:
        code, msg, st = iv.status, f"This interview is {iv.status.replace('_', ' ')}.", 409
    elif now < opens:
        code, msg, st = "too_early", "The interview room isn't open yet.", 425
    elif now >= closes:
        code, msg, st = "expired", "The joining window for this interview has closed.", 410
    else:
        iv.status = InterviewStatus.in_progress
        iv.started_at = now
        db.commit()
        return {"status": iv.status, "started_at": iso(now)}
    db.rollback()
    return JSONResponse(status_code=st, content={"detail": msg, "code": code})


@router.post("/api/interviews/mark-ended")
def mark_ended(body: EndIn, db: DB):
    try:
        b = get_booking(db, body.interview_id)
    except BookingError as e:
        return error(e)
    iv = b.interview
    if iv.status == InterviewStatus.in_progress:
        iv.status = body.status
        iv.ended_at = utcnow()
        iv.end_reason = body.reason
    app = db.scalars(select(Application).where(Application.candidate_id == b.candidate_id, Application.job_id == b.job_id)).first()
    if app is not None and ROUND_KEY.fullmatch(b.round or "") and app.stage == stage_booked(b.round):
        app.stage = stage_done(b.round)
        if body.score10 is not None:
            app.round_scores = {**(app.round_scores or {}), b.round: round(body.score10, 1)}
    db.commit()
    return {"status": iv.status, "round": b.round, "application_id": app.id if app else None,
            "stage": app.stage if app else None, "pass_mark": _pass_mark(b.job, b.round), "invite": _invite_mode(b.job, b.round),
            "invite_delay_hours": _invite_delay_hours(b.job, b.round), "is_last": last_round(b.job) == b.round,
            "next_round": next_round(b.job, b.round)}


@router.post("/api/interviews/{interview_id}/completion-email")
def send_completion_email(interview_id: InterviewId, db: DB, settings: Annotated[Settings, Depends(get_settings)]):
    """Confirmation email to the candidate after a finished interview. Sent once: a repeat call returns 'already_sent'.
    A failed send is retried here (3 tries) and can be called again later; it never re-submits the interview."""
    try:
        b = get_booking(db, interview_id)
    except BookingError as e:
        return error(e)
    if b.interview.status != InterviewStatus.completed:
        return JSONResponse({"error": "not_completed", "message": "The interview is not completed."}, status_code=409)
    already = db.scalars(select(EmailLog).where(EmailLog.interview_id == interview_id, EmailLog.kind == "interview_completed", EmailLog.status == "sent")).first()
    company = (b.job.company.name if b.job.company_id and b.job.company else "") or settings.company_name
    if already is not None:
        return {"status": "already_sent", "company": company}
    mail = interview_completed_email(settings, b.candidate.email, b.candidate.full_name, b.job.title, company, round_name(b.job, b.round), _result_note(b.job) if b.round == last_round(b.job) else "")
    last = ""
    for attempt in range(3):
        try:
            mid = send_email(settings, mail)
        except EmailError as e:
            last = str(e)[:500]
            db.add(EmailLog(interview_id=interview_id, kind="interview_completed", to_email=mail.to, subject=mail.subject, status="failed", error=last))
            db.commit()
            continue
        db.add(EmailLog(interview_id=interview_id, kind="interview_completed", to_email=mail.to, subject=mail.subject, status="sent", message_id=mid))
        db.commit()
        return {"status": "sent", "company": company}
    return {"status": "failed", "error": last, "company": company}


def _pass_mark(job: Job, rnd: str) -> float | None:
    try:
        cfg = ((job.config or {}).get("rounds") or {}).get(rnd) or extra_cfg(job, rnd)
        return float(cfg.get("pass_mark", cfg.get("passMark")))
    except (TypeError, ValueError, AttributeError):
        return None


def _days_to_hours(days, default: int) -> int:
    try:
        return round(max(0.0, min(14.0, float(days))) * 24)
    except (TypeError, ValueError):
        return default


def _invite_delay_hours(job: Job, rnd: str = "technical") -> int:
    """HR's "send the next round after N days (fractions = hours)" (Interview Flow page); 1 day when HR has not set it.
    Round 1 reads its own nextDelayDays (when Round 2 follows); an invite to an extra round reads that round's inviteDays."""
    nxt = next_round(job, rnd)
    if nxt is not None and nxt not in ROUNDS:
        return _days_to_hours(extra_cfg(job, nxt).get("inviteDays"), 24)
    return _days_to_hours((((job.config or {}).get("rounds") or {}).get("technical") or {}).get("nextDelayDays"), 24)


def _invite_mode(job: Job, rnd: str = "technical") -> str:
    """Only Round 1 can ask HR to approve the next round first; later rounds are invited automatically."""
    if rnd != "technical":
        return "auto"
    return (((job.config or {}).get("rounds") or {}).get("technical") or {}).get("next_round") or "auto"


@router.post("/api/interviews/{interview_id}/security-events", status_code=201)
def post_security_event(interview_id: InterviewId, body: SecurityEventIn, db: DB):
    try:
        get_booking(db, interview_id)
    except BookingError as e:
        return error(e)
    db.add(SecurityEvent(interview_id=interview_id, event_type=body.event_type, severity=body.severity, detail=body.detail))
    db.commit()
    return {"ok": True}


# ---- read-only database viewer (HR dashboard "Database" page) ----------------------------------------------------

_SECRET_COLS = ("token", "secret", "password", "hash")


@router.get("/api/hr/db")
def db_tables(db: DB):
    """Every table with its row count (read-only)."""
    from sqlalchemy import inspect, text

    names = [n for n in sorted(inspect(db.get_bind()).get_table_names()) if n != "alembic_version"]
    return [{"table": n, "rows": db.execute(text(f'select count(*) from "{n}"')).scalar_one()} for n in names]


@router.get("/api/hr/db/{table}")
def db_rows(table: str, db: DB, limit: int = Query(100, ge=1, le=500)):
    """The first rows of one table (read-only). Token / secret / hash columns are masked."""
    import json
    from sqlalchemy import inspect, text

    insp = inspect(db.get_bind())
    if table == "alembic_version" or table not in insp.get_table_names():
        raise HTTPException(404, "No such table.")
    cols = [c["name"] for c in insp.get_columns(table)]
    res = db.execute(text(f'select * from "{table}" limit :n'), {"n": limit})

    def cell(name: str, v):
        if v is None:
            return None
        if any(s in name.lower() for s in _SECRET_COLS):
            return "••••••"
        if isinstance(v, (dict, list)):
            v = json.dumps(v, default=str)
        s = v if isinstance(v, (int, float, bool)) else str(v)
        return s[:400] + "…" if isinstance(s, str) and len(s) > 400 else s

    total = db.execute(text(f'select count(*) from "{table}"')).scalar_one()
    return {"table": table, "columns": cols, "total": total, "rows": [[cell(c, v) for c, v in zip(cols, row)] for row in res.fetchall()]}

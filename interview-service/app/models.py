"""Database entities for scheduling, joining, the interview itself and its evaluation.

Status values are plain strings (constants below) so migrations stay simple.
Tables for phases 7–10 (questions, answers, evaluations, transcript, report) are created now so the
schema is complete; the AI interviewer agent fills them.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from datetime import time as dtime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, UTCDateTime, utcnow


def new_uuid() -> str:
    return str(uuid.uuid4())


class BookingStatus:
    confirmed = "confirmed"
    cancelled = "cancelled"


class InterviewStatus:
    scheduled = "scheduled"
    in_progress = "in_progress"
    completed = "completed"
    terminated = "terminated"
    cancelled = "cancelled"
    expired = "expired"  # never joined


class ReminderStatus:
    scheduled = "scheduled"
    sending = "sending"
    sent = "sent"
    cancelled = "cancelled"  # booking cancelled or rescheduled
    skipped = "skipped"  # too late to be useful
    failed = "failed"


class EmailStatus:
    pending = "pending"
    sent = "sent"
    retrying = "retrying"
    failed = "failed"


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------- people & jobs


class Candidate(Timestamps, Base):
    __tablename__ = "candidates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False)  # stored lower-case
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32))
    resume_filename: Mapped[str | None] = mapped_column(String(255))
    resume_path: Mapped[str | None] = mapped_column(String(500))  # relative to RESUME_STORAGE_DIR
    resume_text: Mapped[str | None] = mapped_column(Text)
    resume_data: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)  # the uploaded file itself
    resume_mime: Mapped[str | None] = mapped_column(String(100))
    resume_uploaded_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    bookings: Mapped[list[InterviewBooking]] = relationship(back_populates="candidate")


class Company(Timestamps, Base):
    """A company that signed up on Hire Talent. Jobs, applicants and interviews are scoped to it."""

    __tablename__ = "companies"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    website: Mapped[str | None] = mapped_column(String(200))
    size: Mapped[str | None] = mapped_column(String(32))


class HrUser(Timestamps, Base):
    __tablename__ = "hr_users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    company_id: Mapped[str] = mapped_column(ForeignKey("companies.id"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(254), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(String(16), default="owner", nullable=False)

    company: Mapped[Company] = relationship()


class Job(Timestamps, Base):
    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # slug used by the web app
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    team: Mapped[str | None] = mapped_column(String(120))
    employment_type: Mapped[str | None] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(16), default="open", nullable=False)
    config: Mapped[dict | None] = mapped_column(JSON)  # HR input: JD, resume cutoff, round settings (set from /hr/positions)
    company_id: Mapped[str | None] = mapped_column(ForeignKey("companies.id"), index=True)  # owner company (None = platform demo roles)

    company: Mapped[Company | None] = relationship()
    descriptions: Mapped[list[JobDescription]] = relationship(back_populates="job", order_by="JobDescription.created_at")


class JobDescription(Base):
    """Versioned JD. Each interview keeps the exact version the candidate booked against."""

    __tablename__ = "job_descriptions"
    __table_args__ = (UniqueConstraint("job_id", "content_hash", name="uq_jd_job_hash"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    responsibilities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    required_skills: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    preferred_skills: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    experience_min: Mapped[int | None] = mapped_column(Integer)
    experience_max: Mapped[int | None] = mapped_column(Integer)
    full_text: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)

    job: Mapped[Job] = relationship(back_populates="descriptions")


class Application(Timestamps, Base):
    """A candidate's application for a job (created when the application is submitted). The scheduling page is opened
    from it, so who is booking and for which job always comes from this row, never from the URL."""

    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("candidate_id", "job_id", name="uq_application_candidate_job"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    candidate_id: Mapped[str] = mapped_column(ForeignKey("candidates.id"), nullable=False, index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id"), nullable=False, index=True)
    screening_score: Mapped[int | None] = mapped_column(Integer)  # 0..100, computed on the server from the resume
    screening_decision: Mapped[str | None] = mapped_column(String(16))  # proceed | review | not_matched
    score10: Mapped[float | None] = mapped_column(Float)  # resume match out of 10
    result: Mapped[dict | None] = mapped_column(JSON)  # screening breakdown shown on the success page
    # screened -> r1_booked -> r1_done -> r2_invited -> r2_booked -> r2_done -> r3_invited -> r3_booked -> r3_done ... (round n = "x(n-2)" for n >= 3)
    stage: Mapped[str] = mapped_column(String(16), default="screened", nullable=False)
    round_scores: Mapped[dict | None] = mapped_column(JSON)  # {"technical": 7.8, "hr": 8.4}
    final_decision: Mapped[str | None] = mapped_column(String(16))  # selected | rejected (by HR)
    # the Round 2 invite mail is sent later (1 day after Round 1): when, and the signed link to put in it
    r2_invite_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    r2_invite_url: Mapped[str | None] = mapped_column(String(600))
    # the final result mail (selected / not selected) goes out some time after HR decides (default 2 days)
    result_mail_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    result_mail_status: Mapped[str | None] = mapped_column(String(12))  # pending | sent | failed

    candidate: Mapped[Candidate] = relationship()
    job: Mapped[Job] = relationship()


# ---------------------------------------------------------------- scheduling


class InterviewAvailability(Timestamps, Base):
    """A recruiter's availability for one job role (or NULL = every role without its own).

    Bookable slots are *generated* from `rules` (weekly hours + custom dates) minus `blocked` dates, in the
    recruiter's time zone. Nothing is stored per slot until somebody books one (see InterviewSlot).
    """

    __tablename__ = "interview_availability"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    job_id: Mapped[str | None] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)  # IANA; rule times are local to it
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)  # 15 / 30 / 45 / 60
    slot_interval_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)  # step between offered starts
    buffer_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)  # gap required between interviews
    max_per_day: Mapped[int | None] = mapped_column(Integer)  # NULL = unlimited
    min_notice_minutes: Mapped[int] = mapped_column(Integer, default=120, nullable=False)
    booking_window_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by: Mapped[str | None] = mapped_column(String(120))

    rules: Mapped[list[AvailabilityRule]] = relationship(back_populates="availability", cascade="all, delete-orphan", order_by="AvailabilityRule.start_time")
    blocked: Mapped[list[BlockedDate]] = relationship(back_populates="availability", cascade="all, delete-orphan", order_by="BlockedDate.blocked_on")


class AvailabilityRule(Base):
    """Hours the recruiter is free. kind='weekly': every `weekday` (0=Mon). kind='date': a custom date, which
    replaces the weekly hours for that date (so it can also open a weekday that is normally off)."""

    __tablename__ = "availability_rules"
    __table_args__ = (
        CheckConstraint("kind IN ('weekly','date')", name="ck_rule_kind"),
        CheckConstraint("end_time > start_time", name="ck_rule_order"),
        Index("ix_rule_availability", "availability_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    availability_id: Mapped[str] = mapped_column(ForeignKey("interview_availability.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(8), nullable=False)
    weekday: Mapped[int | None] = mapped_column(Integer)
    on_date: Mapped[date | None] = mapped_column(Date)
    start_time: Mapped[dtime] = mapped_column(Time, nullable=False)
    end_time: Mapped[dtime] = mapped_column(Time, nullable=False)

    availability: Mapped[InterviewAvailability] = relationship(back_populates="rules")


class BlockedDate(Base):
    """A day with no interviews (holiday, leave). availability_id NULL = blocked for every role."""

    __tablename__ = "blocked_dates"
    __table_args__ = (Index("ix_blocked_date", "blocked_on"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    availability_id: Mapped[str | None] = mapped_column(ForeignKey("interview_availability.id", ondelete="CASCADE"))
    blocked_on: Mapped[date] = mapped_column(Date, nullable=False)  # a calendar day in the availability's time zone
    reason: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)

    availability: Mapped[InterviewAvailability | None] = relationship(back_populates="blocked")


class InterviewSlot(Base):
    """A slot that has been taken. One row per booking; the partial unique index is the database-level
    guarantee that the same start time of an availability can't be booked twice."""

    __tablename__ = "interview_slots"
    __table_args__ = (
        Index(
            "uq_slot_booked",
            "availability_id",
            "starts_at",
            unique=True,
            postgresql_where=text("status = 'booked'"),
            sqlite_where=text("status = 'booked'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    availability_id: Mapped[str] = mapped_column(ForeignKey("interview_availability.id"), nullable=False, index=True)
    booking_id: Mapped[str] = mapped_column(ForeignKey("interview_bookings.id", ondelete="CASCADE"), unique=True, nullable=False)
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="booked", nullable=False)  # booked | released


class Interview(Timestamps, Base):
    __tablename__ = "interviews"

    # Public id: random, URL-safe, also names the LiveKit room (interview-<id>).
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    candidate_id: Mapped[str] = mapped_column(ForeignKey("candidates.id"), nullable=False, index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id"), nullable=False, index=True)
    job_description_id: Mapped[str] = mapped_column(ForeignKey("job_descriptions.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default=InterviewStatus.scheduled, nullable=False, index=True)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    end_reason: Mapped[str | None] = mapped_column(String(255))
    interview_plan: Mapped[dict | None] = mapped_column(JSON)  # phase 8: competencies generated from JD + resume

    candidate: Mapped[Candidate] = relationship()
    job: Mapped[Job] = relationship()
    job_description: Mapped[JobDescription] = relationship()
    booking: Mapped[InterviewBooking] = relationship(back_populates="interview", uselist=False)


class InterviewBooking(Timestamps, Base):
    __tablename__ = "interview_bookings"
    __table_args__ = (
        # The database itself refuses a second active booking for the same slot ...
        Index(
            "uq_booking_active_slot",
            "availability_id",
            "starts_at",
            unique=True,
            postgresql_where=text("status = 'confirmed'"),
            sqlite_where=text("status = 'confirmed'"),
        ),
        # ... and a second active booking by the same candidate for the same job and round.
        Index(
            "uq_booking_active_candidate_job",
            "candidate_id",
            "job_id",
            "round",
            unique=True,
            postgresql_where=text("status = 'confirmed'"),
            sqlite_where=text("status = 'confirmed'"),
        ),
        Index("ix_booking_starts_at", "starts_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), unique=True, nullable=False)
    candidate_id: Mapped[str] = mapped_column(ForeignKey("candidates.id"), nullable=False)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id"), nullable=False)
    availability_id: Mapped[str] = mapped_column(ForeignKey("interview_availability.id"), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    candidate_timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    round: Mapped[str] = mapped_column(String(16), default="technical", nullable=False)  # technical | hr
    status: Mapped[str] = mapped_column(String(16), default=BookingStatus.confirmed, nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)  # +1 on every reschedule
    rescheduled_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cancelled_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    cancel_reason: Mapped[str | None] = mapped_column(String(255))

    confirmation_email_status: Mapped[str] = mapped_column(String(16), default=EmailStatus.pending, nullable=False)
    confirmation_email_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    confirmation_email_next_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    confirmation_email_sent_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    confirmation_email_error: Mapped[str | None] = mapped_column(String(500))

    interview: Mapped[Interview] = relationship(back_populates="booking")
    candidate: Mapped[Candidate] = relationship(back_populates="bookings")
    job: Mapped[Job] = relationship()
    availability: Mapped[InterviewAvailability] = relationship()
    reminders: Mapped[list[InterviewReminder]] = relationship(back_populates="booking", order_by="InterviewReminder.send_at")


class InterviewToken(Base):
    """Join-link token. Only its SHA-256 is stored; the link is re-derivable with JOIN_TOKEN_SECRET + nonce."""

    __tablename__ = "interview_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[str] = mapped_column(ForeignKey("candidates.id"), nullable=False)
    purpose: Mapped[str] = mapped_column(String(16), default="join", nullable=False)
    nonce: Mapped[str] = mapped_column(String(64), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    revoke_reason: Mapped[str | None] = mapped_column(String(64))
    last_used_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    use_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class InterviewReminder(Base):
    __tablename__ = "interview_reminders"
    __table_args__ = (Index("ix_reminder_due", "status", "send_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    booking_id: Mapped[str] = mapped_column(ForeignKey("interview_bookings.id", ondelete="CASCADE"), nullable=False, index=True)
    offset_minutes: Mapped[int] = mapped_column(Integer, nullable=False)  # 1440 = 24 h, 30 = 30 min
    send_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    booking_version: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default=ReminderStatus.scheduled, nullable=False)
    claimed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    sent_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    error: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)

    booking: Mapped[InterviewBooking] = relationship(back_populates="reminders")


class EmailLog(Base):
    """Every email attempt, for support and audit."""

    __tablename__ = "email_log"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str | None] = mapped_column(ForeignKey("interviews.id", ondelete="SET NULL"), index=True)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)  # confirmation, reminder_1440, cancelled ...
    to_email: Mapped[str] = mapped_column(String(254), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    message_id: Mapped[str | None] = mapped_column(String(255))
    error: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


# ---------------------------------------------------------------- interview content (phases 7–10)


class InterviewQuestion(Base):
    __tablename__ = "interview_questions"
    __table_args__ = (UniqueConstraint("interview_id", "seq", name="uq_question_seq"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    competency: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # technical, behavioral, project, follow_up
    difficulty: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    parent_question_id: Mapped[str | None] = mapped_column(ForeignKey("interview_questions.id"))
    source: Mapped[dict | None] = mapped_column(JSON)  # which JD requirement / resume item it probes
    asked_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class CandidateAnswer(Base):
    __tablename__ = "candidate_answers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    question_id: Mapped[str] = mapped_column(ForeignKey("interview_questions.id", ondelete="CASCADE"), unique=True, nullable=False)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)  # speech-to-text transcript of the answer
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class InterviewEvaluation(Base):
    """Rubric score of one answer. Never uses face, accent, appearance, emotion or eye movement."""

    __tablename__ = "interview_evaluations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    answer_id: Mapped[str] = mapped_column(ForeignKey("candidate_answers.id", ondelete="CASCADE"), unique=True, nullable=False)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    relevance: Mapped[float] = mapped_column(Float, nullable=False)
    technical_correctness: Mapped[float] = mapped_column(Float, nullable=False)
    conceptual_understanding: Mapped[float] = mapped_column(Float, nullable=False)
    practical_application: Mapped[float] = mapped_column(Float, nullable=False)
    explanation_quality: Mapped[float] = mapped_column(Float, nullable=False)
    completeness: Mapped[float] = mapped_column(Float, nullable=False)
    overall: Mapped[float] = mapped_column(Float, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    evidence: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    missing_concepts: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    model: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class InterviewTranscript(Base):
    __tablename__ = "interview_transcripts"
    __table_args__ = (UniqueConstraint("interview_id", "seq", name="uq_transcript_seq"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    speaker: Mapped[str] = mapped_column(String(16), nullable=False)  # ai | candidate
    text: Mapped[str] = mapped_column(Text, nullable=False)
    spoken_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class InterviewReport(Base):
    __tablename__ = "interview_reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), unique=True, nullable=False)
    overall_score: Mapped[float | None] = mapped_column(Float)
    recommendation: Mapped[str | None] = mapped_column(String(32))  # advisory only; the recruiter decides
    content: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    model: Mapped[str | None] = mapped_column(String(64))
    generated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


class SecurityEvent(Base):
    """Join-link abuse, proctoring events, etc. Reported separately from the skill assessment."""

    __tablename__ = "security_events"
    __table_args__ = (Index("ix_security_events_at", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    interview_id: Mapped[str | None] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), index=True)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="info", nullable=False)
    detail: Mapped[str | None] = mapped_column(String(500))
    ip_address: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False)


# ---------------------------------------------------------------- site analytics


class SiteEvent(Base):
    """One page view or click on the public site (who visited, from where, on what device). No name, email or raw IP is
    stored: a random visitor id from the browser and a salted hash of the IP, only for counting unique visitors."""

    __tablename__ = "site_events"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, nullable=False, index=True)
    visitor_id: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    session_id: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # pageview | click | apply
    path: Mapped[str] = mapped_column(String(300), nullable=False)
    target: Mapped[str | None] = mapped_column(String(160))  # what was clicked (button text), or the role title
    source: Mapped[str | None] = mapped_column(String(80))  # utm_source, or the referring site, or "direct"
    referrer: Mapped[str | None] = mapped_column(String(300))
    device: Mapped[str | None] = mapped_column(String(16))  # mobile | tablet | desktop
    browser: Mapped[str | None] = mapped_column(String(32))
    os: Mapped[str | None] = mapped_column(String(32))
    language: Mapped[str | None] = mapped_column(String(16))
    screen: Mapped[str | None] = mapped_column(String(16))
    ip_hash: Mapped[str | None] = mapped_column(String(24))

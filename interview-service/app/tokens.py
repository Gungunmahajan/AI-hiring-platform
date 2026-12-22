"""Secure join-link tokens.

raw token = base64url(HMAC-SHA256(JOIN_TOKEN_SECRET, "<token id>:<nonce>"))   (256 bits)
stored    = SHA-256(raw token)  — a database leak alone never reveals a working link.

Because the raw token is derived, reminder emails can include the same link later without storing it.
Rescheduling or cancelling revokes the old token; a new booking time gets a new token.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import Settings
from .db import utcnow
from .models import Interview, InterviewBooking, InterviewToken


def _derive(settings: Settings, token_id: str, nonce: str) -> str:
    mac = hmac.new(settings.join_token_secret.get_secret_value().encode(), f"{token_id}:{nonce}".encode(), hashlib.sha256)
    return base64.urlsafe_b64encode(mac.digest()).rstrip(b"=").decode()


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def token_expiry(settings: Settings, booking: InterviewBooking) -> datetime:
    """The link stops working when the join window closes."""
    return booking.starts_at + timedelta(minutes=settings.join_late_minutes)


def issue_join_token(db: Session, settings: Settings, booking: InterviewBooking) -> InterviewToken:
    """Creates a new join token for the booking (caller revokes older ones first)."""
    tok = InterviewToken(
        interview_id=booking.interview_id,
        candidate_id=booking.candidate_id,
        purpose="join",
        nonce=secrets.token_urlsafe(24),
        expires_at=token_expiry(settings, booking),
        token_hash="",
    )
    db.add(tok)
    db.flush()  # assigns tok.id
    tok.token_hash = hash_token(_derive(settings, tok.id, tok.nonce))
    return tok


def revoke_tokens(db: Session, interview_id: str, reason: str) -> None:
    db.execute(
        update(InterviewToken)
        .where(InterviewToken.interview_id == interview_id, InterviewToken.revoked_at.is_(None))
        .values(revoked_at=utcnow(), revoke_reason=reason)
    )


def active_token(db: Session, interview_id: str) -> InterviewToken | None:
    return db.scalars(
        select(InterviewToken)
        .where(InterviewToken.interview_id == interview_id, InterviewToken.revoked_at.is_(None))
        .order_by(InterviewToken.created_at.desc())
    ).first()


def join_url(settings: Settings, tok: InterviewToken) -> str:
    return f"{settings.public_app_url}/interview/join/{tok.interview_id}/{_derive(settings, tok.id, tok.nonce)}"


# ---------------------------------------------------------------- validation


class JoinStatus:
    ok = "ok"
    invalid = "invalid"  # unknown token, wrong interview, wrong candidate
    revoked = "revoked"  # replaced by a reschedule
    expired = "expired"  # join window closed
    cancelled = "cancelled"
    too_early = "too_early"
    finished = "finished"  # interview already completed / terminated
    in_progress = "in_progress"


@dataclass
class JoinCheck:
    status: str
    interview: Interview | None = None
    booking: InterviewBooking | None = None
    opens_at: datetime | None = None
    closes_at: datetime | None = None


def check_join(db: Session, settings: Settings, interview_id: str, raw_token: str, now: datetime | None = None) -> JoinCheck:
    """Validates a join link. Constant-time hash lookup; every failure reveals as little as possible."""
    now = now or utcnow()
    if not raw_token or len(raw_token) > 128:
        return JoinCheck(JoinStatus.invalid)
    tok = db.scalars(select(InterviewToken).where(InterviewToken.token_hash == hash_token(raw_token))).first()
    if tok is None or not hmac.compare_digest(tok.interview_id.encode(), interview_id.encode()) or tok.purpose != "join":
        return JoinCheck(JoinStatus.invalid)

    iv = db.get(Interview, tok.interview_id)
    booking = iv.booking if iv else None
    if iv is None or booking is None or booking.candidate_id != tok.candidate_id or iv.candidate_id != tok.candidate_id:
        return JoinCheck(JoinStatus.invalid)

    opens_at = booking.starts_at - timedelta(minutes=settings.join_early_minutes)
    closes_at = booking.starts_at + timedelta(minutes=settings.join_late_minutes)
    res = JoinCheck(JoinStatus.ok, iv, booking, opens_at, closes_at)

    if booking.status == "cancelled" or iv.status == "cancelled":
        res.status = JoinStatus.cancelled
    elif tok.revoked_at is not None:
        res.status = JoinStatus.revoked
    elif iv.status in ("completed", "terminated"):
        res.status = JoinStatus.finished
    elif iv.status == "in_progress":
        res.status = JoinStatus.in_progress  # the room's own session token handles rejoin
    elif iv.status == "expired" or now >= tok.expires_at or now >= closes_at:
        res.status = JoinStatus.expired
    elif now < opens_at:
        res.status = JoinStatus.too_early
    return res


def reschedule_sig(settings: Settings, interview_id: str) -> str:
    import hashlib
    import hmac
    key = settings.internal_api_key.get_secret_value().encode()
    return hmac.new(key, f"reschedule:{interview_id}".encode(), hashlib.sha256).hexdigest()[:40]


def reschedule_url(settings: Settings, interview_id: str) -> str:
    """The "Reschedule interview" link in the confirmation email; the web app checks the signature before opening the booking page."""
    return f"{settings.public_app_url}/interview/reschedule/{interview_id}?s={reschedule_sig(settings, interview_id)}"

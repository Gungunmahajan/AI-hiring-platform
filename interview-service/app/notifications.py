"""Delivering confirmation, reminder and cancellation emails, with retries and no duplicates.

Reminders are at-most-once: a reminder is claimed (status 'sending') in its own transaction before the
SMTP call, so two workers can never both send it. If a worker dies mid-send, the claim goes stale and is
marked failed rather than re-sent. Confirmation emails are retried with backoff because they carry the link.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .config import Settings
from .db import utcnow
from .emailer import EmailError, OutgoingEmail, cancellation_email, confirmation_email, reminder_email, retry_delay, send_email
from .models import BookingStatus, EmailLog, EmailStatus, InterviewBooking, InterviewReminder, InterviewStatus, ReminderStatus
from .tokens import active_token, join_url

log = logging.getLogger("interview.notify")

STALE_CLAIM = timedelta(minutes=10)


def _send_logged(db: Session, settings: Settings, booking: InterviewBooking, kind: str, mail: OutgoingEmail) -> None:
    """Sends and records the attempt. Re-raises EmailError after logging it."""
    try:
        mid = send_email(settings, mail)
    except EmailError as e:
        db.add(EmailLog(interview_id=booking.interview_id, kind=kind, to_email=mail.to, subject=mail.subject, status="failed", error=str(e)[:500]))
        raise
    db.add(EmailLog(interview_id=booking.interview_id, kind=kind, to_email=mail.to, subject=mail.subject, status="sent", message_id=mid))


def deliver_confirmation(db: Session, settings: Settings, booking: InterviewBooking, now: datetime | None = None) -> str:
    """Sends the confirmation (or 'rescheduled') email now. Commits. Returns the new email status."""
    now = now or utcnow()
    # Lease the booking (row lock + push next_at out) so the API and the beat loop never send it twice at once.
    booking = db.scalars(
        select(InterviewBooking).where(InterviewBooking.id == booking.id).with_for_update().execution_options(populate_existing=True)
    ).one()
    leased = booking.confirmation_email_next_at is not None and booking.confirmation_email_next_at > now
    if (
        booking.status != BookingStatus.confirmed
        or booking.confirmation_email_status not in (EmailStatus.pending, EmailStatus.retrying)
        or leased
    ):
        db.rollback()
        return booking.confirmation_email_status
    tok = active_token(db, booking.interview_id)
    if tok is None:
        booking.confirmation_email_status = EmailStatus.failed
        booking.confirmation_email_error = "no active join token"
        db.commit()
        return booking.confirmation_email_status
    booking.confirmation_email_attempts += 1
    booking.confirmation_email_next_at = now + STALE_CLAIM
    db.commit()
    try:
        _send_logged(db, settings, booking, "rescheduled" if booking.version > 1 else "confirmation",
                     confirmation_email(settings, booking, join_url(settings, tok), rescheduled=booking.version > 1))
    except EmailError as e:
        last = booking.confirmation_email_attempts >= settings.email_max_attempts
        booking.confirmation_email_status = EmailStatus.failed if last else EmailStatus.retrying
        booking.confirmation_email_error = str(e)[:500]
        booking.confirmation_email_next_at = None if last else now + retry_delay(booking.confirmation_email_attempts)
        log.warning("confirmation email failed interview=%s attempt=%s: %s", booking.interview_id, booking.confirmation_email_attempts, e)
    else:
        booking.confirmation_email_status = EmailStatus.sent
        booking.confirmation_email_sent_at = now
        booking.confirmation_email_error = None
        booking.confirmation_email_next_at = None
    db.commit()
    return booking.confirmation_email_status


def deliver_cancellation(db: Session, settings: Settings, booking: InterviewBooking) -> bool:
    try:
        _send_logged(db, settings, booking, "cancelled", cancellation_email(settings, booking))
        return True
    except EmailError as e:
        log.warning("cancellation email failed interview=%s: %s", booking.interview_id, e)
        return False
    finally:
        db.commit()


def _claim_reminder(db: Session, reminder_id: str, now: datetime) -> InterviewReminder | None:
    """Atomically moves one due reminder from 'scheduled' to 'sending'. None if someone else took it."""
    r = db.scalars(
        select(InterviewReminder)
        .where(InterviewReminder.id == reminder_id, InterviewReminder.status == ReminderStatus.scheduled)
        .with_for_update(skip_locked=True)
    ).first()
    if r is None:
        db.rollback()
        return None
    r.status = ReminderStatus.sending
    r.claimed_at = now
    db.commit()
    return r


def send_reminder(db: Session, settings: Settings, reminder_id: str, now: datetime | None = None) -> str:
    now = now or utcnow()
    r = _claim_reminder(db, reminder_id, now)
    if r is None:
        return "not_claimed"
    b = r.booking
    skip = None
    if b.status != BookingStatus.confirmed:
        skip = (ReminderStatus.cancelled, "booking cancelled")
    elif r.booking_version != b.version:
        skip = (ReminderStatus.cancelled, "booking rescheduled")
    elif b.interview.status != InterviewStatus.scheduled:
        skip = (ReminderStatus.skipped, f"interview {b.interview.status}")
    elif now >= b.starts_at:
        skip = (ReminderStatus.skipped, "interview already started")
    tok = None if skip else active_token(db, b.interview_id)
    if not skip and tok is None:
        skip = (ReminderStatus.failed, "no active join token")
    if skip:
        r.status, r.error = skip
        db.commit()
        return r.status
    try:
        _send_logged(db, settings, b, f"reminder_{r.offset_minutes}", reminder_email(settings, b, r.offset_minutes, join_url(settings, tok)))
    except EmailError as e:
        r.status, r.error = ReminderStatus.failed, str(e)[:500]
    else:
        r.status, r.sent_at = ReminderStatus.sent, now
    db.commit()
    return r.status


def dispatch_due(db: Session, settings: Settings, now: datetime | None = None) -> dict[str, int]:
    """One pass of the background loop (Celery beat calls it every minute; `python -m app.cli dispatch` too)."""
    from .scheduling import expire_unjoined  # local import: scheduling imports this package's siblings

    now = now or utcnow()
    stats = {"reminders_sent": 0, "reminders_other": 0, "confirmations": 0, "stale": 0, "expired": 0}

    # 1. Claims older than STALE_CLAIM belong to a worker that died mid-send: never resend (no duplicates).
    for r in db.scalars(select(InterviewReminder).where(InterviewReminder.status == ReminderStatus.sending, InterviewReminder.claimed_at < now - STALE_CLAIM)):
        r.status, r.error = ReminderStatus.failed, "worker interrupted while sending; not retried to avoid duplicates"
        stats["stale"] += 1
    db.commit()

    # 2. Due reminders.
    due = db.scalars(
        select(InterviewReminder.id).where(InterviewReminder.status == ReminderStatus.scheduled, InterviewReminder.send_at <= now).order_by(InterviewReminder.send_at).limit(200)
    ).all()
    for rid in due:
        res = send_reminder(db, settings, rid, now)
        stats["reminders_sent" if res == ReminderStatus.sent else "reminders_other"] += 1

    # 3. Confirmation emails that are pending or waiting for a retry.
    pending = db.scalars(
        select(InterviewBooking).where(
            InterviewBooking.status == BookingStatus.confirmed,
            or_(InterviewBooking.confirmation_email_status == EmailStatus.pending, InterviewBooking.confirmation_email_status == EmailStatus.retrying),
            InterviewBooking.confirmation_email_next_at <= now,
        ).limit(100)
    ).all()
    for b in pending:
        deliver_confirmation(db, settings, b, now)
        stats["confirmations"] += 1

    # 4. No-shows.
    stats["expired"] = expire_unjoined(db, settings, now)
    db.commit()
    if any(stats.values()):
        log.info("dispatch %s", stats)
    return stats

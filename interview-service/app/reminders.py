"""Reminder rows: one per offset (24 h, 30 min) per booking version.

The database is the queue. A Celery beat job runs every minute and sends what is due
(see notifications.dispatch_due). That avoids long Celery ETAs, which Redis can redeliver
(duplicate emails) and which can't be edited when an interview moves.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import update
from sqlalchemy.orm import Session

from .config import Settings
from .models import InterviewBooking, InterviewReminder, ReminderStatus


def plan_reminders(db: Session, settings: Settings, booking: InterviewBooking, now: datetime) -> list[InterviewReminder]:
    out = []
    for offset in sorted(set(settings.reminder_offsets_minutes), reverse=True):
        send_at = booking.starts_at - timedelta(minutes=offset)
        r = InterviewReminder(
            booking_id=booking.id,
            offset_minutes=offset,
            send_at=send_at,
            booking_version=booking.version,
            # Booked less than 24 h ahead → the confirmation email already covers the 24 h reminder.
            status=ReminderStatus.scheduled if send_at > now else ReminderStatus.skipped,
            error=None if send_at > now else "booked after this reminder was due",
        )
        db.add(r)
        out.append(r)
    return out


def cancel_reminders(db: Session, booking: InterviewBooking, reason: str) -> None:
    db.execute(
        update(InterviewReminder)
        .where(InterviewReminder.booking_id == booking.id, InterviewReminder.status == ReminderStatus.scheduled)
        .values(status=ReminderStatus.cancelled, error=reason)
    )

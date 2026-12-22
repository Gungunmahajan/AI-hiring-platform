"""Celery + Redis background jobs.

Run (from interview-service/):
  worker:  .venv\\Scripts\\celery -A app.celery_app worker --pool=solo -l info     (--pool=solo on Windows)
  beat:    .venv\\Scripts\\celery -A app.celery_app beat -l info
Beat triggers `dispatch_notifications` every minute; the database decides what is due (see reminders.py).
"""

from __future__ import annotations

from celery import Celery

from .config import get_settings
from .db import session_scope

_settings = get_settings()

celery = Celery("interview", broker=_settings.redis_url)
celery.conf.update(
    task_acks_late=False,  # at-most-once for the dispatcher; it is idempotent and runs again next minute
    task_ignore_result=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        "dispatch-notifications": {"task": "interview.dispatch_notifications", "schedule": 60.0, "options": {"expires": 55}},
    },
)
app = celery  # `celery -A app.celery_app` looks for `app` / `celery`


@celery.task(name="interview.dispatch_notifications")
def dispatch_notifications() -> dict[str, int]:
    from .notifications import dispatch_due

    with session_scope() as db:
        return dispatch_due(db, get_settings())


@celery.task(name="interview.send_confirmation", autoretry_for=(), ignore_result=True)
def send_confirmation(booking_id: str) -> str:
    """Optional immediate retry hook; the beat loop also retries pending confirmations."""
    from .models import InterviewBooking
    from .notifications import deliver_confirmation

    with session_scope() as db:
        b = db.get(InterviewBooking, booking_id)
        return deliver_confirmation(db, get_settings(), b) if b else "missing"

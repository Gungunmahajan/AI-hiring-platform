"""Emails every HR user of a job's company about something that happened on that job (applied, scheduled, finished)."""
from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings
from .emailer import EmailError, OutgoingEmail, _layout, _p, _text, send_email
from .models import HrUser, Job

log = logging.getLogger("interview.hr")


def notify_company_hr(db: Session, settings: Settings, job_id: str, subject: str, intro: str, rows: list[tuple[str, str]], path: str, button: str = "Open in HR panel") -> int:
    """Best effort: never raises, so a mail problem cannot break applying or booking. Returns how many mails went out."""
    try:
        job = db.get(Job, job_id)
        if job is None or not job.company_id:
            return 0
        link = (settings.hr_app_url or settings.public_app_url).rstrip("/") + path
        sent = 0
        for u in db.scalars(select(HrUser).where(HrUser.company_id == job.company_id)).all():
            first = (u.name or "there").split()[0]
            text = _text([f"Hi {first},", "", intro, "", *[f"{k}: {v}" for k, v in rows], "", f"{button}:", link])
            mail = OutgoingEmail(to=u.email, to_name=u.name, subject=subject, text=text, html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), rows, (button, link)))
            try:
                send_email(settings, mail)
                sent += 1
            except EmailError as e:
                log.warning("HR mail to %s failed: %s", u.email, e)
        return sent
    except Exception:  # noqa: BLE001
        log.exception("HR notification failed for job %s", job_id)
        return 0

"""Transactional email: confirmation, reminders, cancellation.

Sent over SMTP, so any provider works (SendGrid, Amazon SES, Mailgun, Postmark, Resend, Google Workspace…).
EMAIL_BACKEND=console only logs the message (local development) and is refused in production.
"""

from __future__ import annotations

import html
import logging
import smtplib
import ssl
from dataclasses import dataclass
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid, parseaddr
from zoneinfo import ZoneInfo

from .config import Settings
from .db import utcnow
from .models import InterviewBooking
from .tokens import reschedule_url

log = logging.getLogger("interview.email")


class EmailError(Exception):
    pass


@dataclass
class OutgoingEmail:
    to: str
    to_name: str
    subject: str
    text: str
    html: str
    ics: str | None = None


# ---------------------------------------------------------------- transport


def send_email(settings: Settings, mail: OutgoingEmail) -> str:
    """Sends one email. Returns the Message-ID. Raises EmailError on any failure."""
    msg = EmailMessage()
    from_name, from_addr = parseaddr(settings.email_from)
    msg["From"] = formataddr((from_name, from_addr))
    msg["To"] = formataddr((mail.to_name, mail.to))
    msg["Subject"] = mail.subject
    msg["Reply-To"] = settings.email_reply_to or from_addr  # a reachable reply address helps inbox placement
    msg["Date"] = formatdate(localtime=True)
    msg["Auto-Submitted"] = "auto-generated"  # transactional mail, not a mass mailing
    msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "localhost")
    msg.set_content(mail.text)
    msg.add_alternative(mail.html, subtype="html")
    if mail.ics:
        msg.add_attachment(mail.ics.encode(), maintype="text", subtype="calendar", filename="interview.ics")

    if settings.email_backend == "console":
        log.warning("EMAIL (console backend, not sent) to=%s subject=%r\n%s", mail.to, mail.subject, mail.text)
        return msg["Message-ID"]

    try:
        if settings.smtp_security == "ssl":
            smtp: smtplib.SMTP = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=settings.smtp_timeout_seconds, context=ssl.create_default_context())
        else:
            smtp = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=settings.smtp_timeout_seconds)
        with smtp:
            if settings.smtp_security == "starttls":
                smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value() if settings.smtp_password else "")
            refused = smtp.send_message(msg)
            if refused:
                raise EmailError(f"recipient refused: {refused}")
    except (smtplib.SMTPException, OSError) as e:
        raise EmailError(f"{type(e).__name__}: {e}"[:400]) from e
    log.info("email sent to=%s subject=%r id=%s", mail.to, mail.subject, msg["Message-ID"])
    return msg["Message-ID"]


# ---------------------------------------------------------------- formatting


def format_when(b: InterviewBooking) -> tuple[str, str, str]:
    """(date, time range, zone label) in the candidate's time zone."""
    tz = ZoneInfo(b.candidate_timezone)
    s, e = b.starts_at.astimezone(tz), b.ends_at.astimezone(tz)
    date = f"{s:%A}, {s.day} {s:%B %Y}"
    t = lambda d: d.strftime("%I:%M %p").lstrip("0")  # noqa: E731
    off = s.strftime("%z")
    zone = f"{b.candidate_timezone.replace('_', ' ')} (GMT{off[:3]}:{off[3:]})"
    return date, f"{t(s)} – {t(e)}", zone


def _ics(settings: Settings, b: InterviewBooking, join_link: str | None, cancelled: bool = False) -> str:
    fmt = lambda d: d.strftime("%Y%m%dT%H%M%SZ")  # noqa: E731
    desc = f"AI interview for {b.job.title}. Join: {join_link}" if join_link else f"AI interview for {b.job.title}"
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", f"PRODID:-//{settings.company_name}//AI Interview//EN", "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{b.interview_id}@ai-interview",
        f"SEQUENCE:{b.version + (1 if cancelled else 0)}",
        f"DTSTAMP:{fmt(datetime.now(b.starts_at.tzinfo))}",
        f"DTSTART:{fmt(b.starts_at)}",
        f"DTEND:{fmt(b.ends_at)}",
        f"SUMMARY:AI Interview – {b.job.title}",
        f"DESCRIPTION:{desc}",
        *([f"URL:{join_link}"] if join_link else []),
        f"STATUS:{'CANCELLED' if cancelled else 'CONFIRMED'}",
        *(["BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:AI interview in 30 minutes", "END:VALARM"] if not cancelled else []),
        "END:VEVENT", "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"


INSTRUCTIONS = [
    "Use a laptop or desktop with Chrome, Edge or Firefox (mobile browsers are not supported).",
    "Sit in a quiet, well-lit room. Only you may be present.",
    "Have a working camera, microphone and speakers or headphones.",
    "Close other tabs and apps, and disable browser extensions (an Incognito / InPrivate window helps).",
    "The link opens 10 minutes before your start time. You'll run a quick system check first.",
    "Answer in your own words. The AI asks one question at a time and may ask follow-ups.",
]


def _layout(settings: Settings, title: str, intro_html: str, rows: list[tuple[str, str]], button: tuple[str, str] | None, extra_html: str = "") -> str:
    e = html.escape
    row_html = "".join(
        f'<tr><td style="padding:6px 0;color:#64748b;font-size:14px;width:130px;vertical-align:top">{e(k)}</td>'
        f'<td style="padding:6px 0;color:#0f172a;font-size:14px;font-weight:600">{e(v)}</td></tr>'
        for k, v in rows
    )
    btn = (
        f'<tr><td style="padding:8px 32px 8px"><a href="{e(button[1])}" style="display:inline-block;background:#2563eb;color:#ffffff;'
        f'text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:10px">{e(button[0])}</a>'
        f'<p style="margin:12px 0 0;font-size:12px;color:#94a3b8;word-break:break-all">Or paste this link into your browser:<br>{e(button[1])}</p></td></tr>'
        if button else ""
    )
    return f"""<!DOCTYPE html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden">
<tr><td style="background:#2563eb;padding:22px 32px;color:#ffffff;font-size:15px;font-weight:600">{e(settings.company_name + " · " if settings.company_name else "")}AI Interview</td></tr>
<tr><td style="padding:28px 32px 8px"><h1 style="margin:0 0 12px;font-size:22px;color:#0f172a">{e(title)}</h1>{intro_html}</td></tr>
<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;padding:14px 18px">{row_html}</table></td></tr>
{btn}{extra_html}
<tr><td style="padding:20px 32px 28px;border-top:1px solid #e2e8f0;font-size:13px;color:#64748b">
Need help or want to change your time? Contact <a href="mailto:{e(settings.support_email)}" style="color:#2563eb">{e(settings.support_email)}</a>.<br>
This link is personal. Please don't share it.</td></tr>
</table></td></tr></table></body></html>"""


def _p(text: str) -> str:
    return f'<p style="margin:0 0 10px;font-size:15px;line-height:1.55;color:#334155">{html.escape(text)}</p>'


def _instructions_html() -> str:
    items = "".join(f'<li style="margin:0 0 6px">{html.escape(i)}</li>' for i in INSTRUCTIONS)
    return (
        '<tr><td style="padding:16px 32px 4px"><p style="margin:0 0 8px;font-size:15px;font-weight:600;color:#0f172a">Before you join</p>'
        f'<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.5;color:#334155">{items}</ul></td></tr>'
    )


def _rows(b: InterviewBooking) -> list[tuple[str, str]]:
    date, times, zone = format_when(b)
    return [
        ("Role", b.job.title),
        ("Round", round_name(b.job, b.round)),
        ("Date", date),
        ("Time", times),
        ("Time zone", zone),
        ("Duration", f"{b.duration_minutes} minutes"),
        ("Format", "AI video interview"),
        ("Interview ID", b.interview_id),
    ]


def _text(lines: list[str]) -> str:
    return "\n".join(lines).strip() + "\n"


ROUND_NAMES = {"technical": "Round 1 - Skill Showcase", "hr": "Round 2 - Discovery Call"}


def round_name(job, key: str) -> str:
    """"Round 1 - Skill Showcase" ... ; an extra round ("x1" = Round 3) uses the name HR typed (config.extraRounds[n-1].name)."""
    if key in ROUND_NAMES:
        return ROUND_NAMES[key]
    from .scheduling import ROUND_KEY, extra_cfg

    if ROUND_KEY.fullmatch(key or ""):
        n = int(key[1:]) + 2
        nm = str(extra_cfg(job, key).get("name") or "").strip()
        return f"Round {n} - {nm}" if nm else f"Round {n}"
    return "AI interview"


def extra_round_invite_email(settings: Settings, to: str, name: str, job_title: str, schedule_link: str, cleared: str, next_name: str) -> OutgoingEmail:
    """Invite to Round 3+ : `cleared` / `next_name` are full round names, e.g. "Round 2 - Discovery Call" / "Round 3 - Panel Chat"."""
    first = name.split()[0]
    short = next_name.split(" - ", 1)[-1]
    subject = f"You cleared {cleared.split(' - ')[0]} - schedule your {short} ({job_title})"
    intro = f"Congratulations! You cleared {cleared} for the {job_title} role. Please pick a time for your {next_name} (AI interview)."
    text = _text([f"Hi {first},", "", intro, "", f"Schedule your {short}:", schedule_link, "", f"Questions? Contact {settings.support_email}."])
    return OutgoingEmail(
        to=to, to_name=name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), [("Role", job_title), ("Next", next_name)], (f"Schedule {short}", schedule_link)),
    )


def round2_invite_email(settings: Settings, to: str, name: str, job_title: str, schedule_link: str) -> OutgoingEmail:
    first = name.split()[0]
    subject = f"You cleared Round 1 - schedule your Discovery Call ({job_title})"
    intro = f"Congratulations! You cleared the Skill Showcase round for the {job_title} role. Please pick a time for your Discovery Call (AI interview)."
    text = _text([f"Hi {first},", "", intro, "", "Schedule your Discovery Call:", schedule_link, "", f"Questions? Contact {settings.support_email}."])
    return OutgoingEmail(
        to=to, to_name=name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), [("Role", job_title), ("Next", "Round 2 - Discovery Call")], ("Schedule Discovery Call", schedule_link)),
    )


def confirmation_email(settings: Settings, b: InterviewBooking, join_link: str, rescheduled: bool = False) -> OutgoingEmail:
    name = b.candidate.full_name
    first = name.split()[0]
    date, times, zone = format_when(b)
    rn = round_name(b.job, b.round)
    title = f"Your AI Interview ({rn}) Has Been Rescheduled" if rescheduled else f"Your AI Interview ({rn}) Has Been Scheduled"
    intro = f"Your AI interview ({rn}) for the {b.job.title} role is {'now booked for a new time' if rescheduled else 'confirmed'}."
    text = _text([
        f"Hi {first},", "", intro, "",
        f"Role: {b.job.title}", f"Round: {rn}", f"Date: {date}", f"Time: {times} {zone}", f"Duration: {b.duration_minutes} minutes",
        f"Interview ID: {b.interview_id}", "",
        "Join your interview:", join_link, "",
        *(["Your previous link no longer works. Please use this one.", ""] if rescheduled else []),
        "Before you join:", *[f"- {i}" for i in INSTRUCTIONS], "",
        f"Questions? Contact {settings.support_email}.", "This link is personal. Please don't share it.", *(["", settings.company_name] if settings.company_name else []),
    ])
    body = _p(f"Hi {first},") + _p(intro) + (_p("Your previous link no longer works. Please use the button below.") if rescheduled else "")
    # One reschedule is allowed: offer it only while it is still unused and the interview is not an instant "Join now" one.
    can_move = not rescheduled and (b.rescheduled_count or 0) < 1 and b.starts_at - utcnow() > timedelta(minutes=30)
    move_url = reschedule_url(settings, b.interview_id) if can_move else None
    extra = _instructions_html()
    if move_url:
        extra = (
            '<tr><td style="padding:4px 32px 8px"><p style="margin:0 0 8px;font-size:13px;color:#64748b">Can\'t make this time? You can change it once.</p>'
            f'<a href="{html.escape(move_url)}" style="display:inline-block;background:#ffffff;color:#2563eb;text-decoration:none;font-weight:600;font-size:14px;'
            'padding:11px 22px;border-radius:10px;border:1.5px solid #2563eb">Reschedule interview</a></td></tr>'
        ) + extra
        text += f"\n\nCan't make this time? Reschedule once: {move_url}"
    return OutgoingEmail(
        to=b.candidate.email, to_name=name, subject=title, text=text,
        html=_layout(settings, title, body, _rows(b), ("Join now", join_link), extra),
        ics=_ics(settings, b, join_link),
    )


def reminder_email(settings: Settings, b: InterviewBooking, offset_minutes: int, join_link: str) -> OutgoingEmail:
    first = b.candidate.full_name.split()[0]
    date, times, zone = format_when(b)
    when = "tomorrow" if offset_minutes >= 12 * 60 else f"in {offset_minutes} minutes" if offset_minutes < 120 else f"in {offset_minutes // 60} hours"
    subject = f"Reminder: your AI interview starts {when}"
    intro = f"This is a reminder that your AI interview for {b.job.title} starts {when}."
    text = _text([
        f"Hi {first},", "", intro, "", f"Date: {date}", f"Time: {times} {zone}", "", "Join your interview:", join_link, "",
        "Before you join:", *[f"- {i}" for i in INSTRUCTIONS], "", f"Questions? Contact {settings.support_email}.",
    ])
    return OutgoingEmail(
        to=b.candidate.email, to_name=b.candidate.full_name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), _rows(b), ("Join now", join_link), _instructions_html()),
    )


def cancellation_email(settings: Settings, b: InterviewBooking) -> OutgoingEmail:
    first = b.candidate.full_name.split()[0]
    date, times, zone = format_when(b)
    subject = "Your AI interview has been cancelled"
    intro = f"Your AI interview for {b.job.title} on {date} at {times} has been cancelled. The joining link no longer works."
    text = _text([f"Hi {first},", "", intro, "", f"If you have questions, contact {settings.support_email}.", *(["", settings.company_name] if settings.company_name else [])])
    return OutgoingEmail(
        to=b.candidate.email, to_name=b.candidate.full_name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), _rows(b), None), ics=_ics(settings, b, None, cancelled=True),
    )


def interview_completed_email(settings: Settings, to: str, name: str, job_title: str, company: str, round_name: str, result_note: str = "") -> OutgoingEmail:
    """Sent to the candidate once, after the interview is submitted. No result is mentioned: HR decides that later."""
    first = (name or "Candidate").split()[0]
    org = company or settings.company_name or "our organization"
    subject = "Interview Completed - Thank You for Your Participation"
    intro = f"Thank you for attending the interview for the {job_title} position at {org}."
    body = (
        f"We are pleased to confirm that you have successfully completed the {round_name} of your interview. "
        "Your interview responses have been submitted for evaluation. Our recruitment team will review your performance "
        "and communicate the next steps through this email address."
    )
    if result_note:
        body += " " + result_note
    text = _text([
        f"Dear {name or 'Candidate'},", "", intro, "", body, "", "Interview Details:",
        f"- Position: {job_title}", f"- Interview Status: Completed", f"- Round completed: {round_name}", "- Status: Under Review", "",
        "Thank you for your time and interest in joining our organization.", "", "Best Regards,", "Recruitment Team", org,
    ])
    return OutgoingEmail(
        to=to, to_name=name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Dear {name or 'Candidate'},") + _p(intro) + _p(body),
                     [("Position", job_title), ("Interview Status", "Completed"), ("Round completed", round_name), ("Status", "Under Review")], None,
                     _p("Thank you for your time and interest in joining our organization.") + _p(f"Best Regards, Recruitment Team, {org}")),
    )


def hr_result_email(settings: Settings, to: str, to_name: str, candidate: str, job_title: str, round_name: str, outcome: str, score: str, report_link: str) -> OutgoingEmail:
    """Notify HR: a candidate finished an AI interview round."""
    first = (to_name or "there").split()[0]
    subject = f"{candidate} finished {round_name} for {job_title}: {outcome}"
    intro = f"{candidate} has finished {round_name} for the {job_title} role."
    text = _text([f"Hi {first},", "", intro, "", f"Result: {outcome}", f"Score: {score}", "", "Open the interview report:", report_link])
    return OutgoingEmail(
        to=to, to_name=to_name, subject=subject, text=text,
        html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), [("Candidate", candidate), ("Role", job_title), ("Round", round_name), ("Result", outcome), ("Score", score)], ("Open report", report_link)),
    )


def retry_delay(attempt: int) -> timedelta:
    """1, 2, 4, 8 … minutes, capped at 1 hour."""
    return timedelta(minutes=min(60, 2 ** max(0, attempt - 1)))


def result_email(settings: Settings, to: str, name: str, job_title: str, company: str, selected: bool, hr_phone: str = "") -> OutgoingEmail:
    """The final result for the candidate. Selected: the company's HR will get in touch about the next steps and onboarding."""
    org = company or settings.company_name or "our organization"
    hello = f"Dear {name or 'Candidate'},"
    if selected:
        subject = f"Congratulations! You are selected for {job_title} at {org}"
        lines = [
            f"We are delighted to let you know that you have been selected for the {job_title} position at {org}.",
            f"The HR team of {org} will contact you shortly with the next steps of the process and your onboarding.",
        ]
        if hr_phone:
            lines.append(f"You can also reach the HR team on {hr_phone}.")
        closing = "Congratulations once again, and welcome aboard!"
        status = "Selected"
    else:
        subject = f"Your application for {job_title} at {org}"
        lines = [
            f"Thank you for the time and effort you put into the interview process for the {job_title} position at {org}.",
            "After careful consideration, we will not be moving forward with your application this time.",
            "We appreciate your interest and encourage you to apply for future openings that match your skills.",
        ]
        closing = "We wish you every success ahead."
        status = "Not selected"
    text = _text([hello, "", *sum(([x, ""] for x in lines), []), closing, "", "Best Regards,", "Recruitment Team", org])
    rows = [("Position", job_title), ("Company", org), ("Result", status)]
    if selected and hr_phone:
        rows.append(("HR contact", hr_phone))
    return OutgoingEmail(
        to=to, to_name=name, subject=subject, text=text,
        html=_layout(settings, subject, _p(hello) + "".join(_p(x) for x in lines), rows, None, _p(closing) + _p(f"Best Regards, Recruitment Team, {org}")),
    )

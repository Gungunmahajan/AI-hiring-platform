"""Admin commands.

  python -m app.cli seed-availability --days mon,tue,thu,fri --start 10:00 --end 17:00 --tz Asia/Kolkata [--duration 30]
        creates availability for ALL roles (per-role availability is managed from the recruiter dashboard)
  python -m app.cli dispatch          # one pass of the reminder/email loop (what Celery beat runs every minute)
  python -m app.cli test-email --to you@example.com
"""

from __future__ import annotations

import argparse
import json

from .availability import AvailabilityInput, RuleInput, save_availability
from .config import get_settings
from .db import session_scope, utcnow
from .errors import BookingError

DAYS = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("seed-availability", help="create availability for all roles")
    a.add_argument("--days", default="mon,tue,wed,thu,fri", help="comma-separated: mon,tue,wed,thu,fri,sat,sun")
    a.add_argument("--start", default="10:00")
    a.add_argument("--end", default="17:00")
    a.add_argument("--tz", default="Asia/Kolkata")
    a.add_argument("--duration", type=int, default=30)
    a.add_argument("--interval", type=int, default=None)
    a.add_argument("--buffer", type=int, default=0)
    a.add_argument("--max-per-day", type=int, default=None)

    sub.add_parser("dispatch", help="send due reminders / pending emails once")

    t = sub.add_parser("test-email", help="send a test email with the configured SMTP settings")
    t.add_argument("--to", required=True)

    args = p.parse_args(argv)
    settings = get_settings()

    if args.cmd == "seed-availability":
        days = [DAYS[d.strip().lower()[:3]] for d in args.days.split(",") if d.strip()]
        inp = AvailabilityInput(
            job_id=None, title="All roles", timezone=args.tz, duration_minutes=args.duration, slot_interval_minutes=args.interval,
            buffer_minutes=args.buffer, max_per_day=args.max_per_day, created_by="cli",
            rules=[RuleInput(kind="weekly", weekday=d, start=args.start, end=args.end) for d in days],
        )
        try:
            with session_scope() as db:
                av = save_availability(db, inp)
                print("created availability", av.id)
        except BookingError as e:
            print("not created:", e.message)
    elif args.cmd == "dispatch":
        from .notifications import dispatch_due

        with session_scope() as db:
            print(json.dumps(dispatch_due(db, settings)))
    elif args.cmd == "test-email":
        from .emailer import OutgoingEmail, send_email

        mid = send_email(settings, OutgoingEmail(to=args.to, to_name="", subject="AI interview email test",
                                                 text=f"SMTP works. Sent {utcnow().isoformat()}", html="<p>SMTP works.</p>"))
        print("sent", mid)


if __name__ == "__main__":
    main()

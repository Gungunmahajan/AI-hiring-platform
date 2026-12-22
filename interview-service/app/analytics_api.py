"""Site analytics: who visited, from where, what they clicked, and the hiring funnel. Server-to-server (X-Internal-Key)."""
from __future__ import annotations

from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import get_db, utcnow
from .models import Application, Candidate, InterviewBooking, SiteEvent

router = APIRouter()
DB = Annotated[Session, Depends(get_db)]


def _round_reached(stage: str | None) -> int:
    """The round number a stage has been invited to / booked for: r2_invited -> 2, r3_booked -> 3 (r1_done and r2_done count as 1 / 2)."""
    import re

    m = re.fullmatch(r"r([1-9][0-9]?)_(invited|booked|done)", stage or "")
    return int(m.group(1)) if m else 0



class TrackIn(BaseModel):
    visitor_id: Annotated[str, Field(min_length=8, max_length=40)]
    session_id: Annotated[str, Field(min_length=8, max_length=40)]
    kind: Literal["pageview", "click", "apply"]
    path: Annotated[str, Field(max_length=300)]
    target: Annotated[str | None, Field(max_length=160)] = None
    source: Annotated[str | None, Field(max_length=80)] = None
    referrer: Annotated[str | None, Field(max_length=300)] = None
    device: Annotated[str | None, Field(max_length=16)] = None
    browser: Annotated[str | None, Field(max_length=32)] = None
    os: Annotated[str | None, Field(max_length=32)] = None
    language: Annotated[str | None, Field(max_length=16)] = None
    screen: Annotated[str | None, Field(max_length=16)] = None
    ip_hash: Annotated[str | None, Field(max_length=24)] = None


@router.post("/api/analytics/track", status_code=204)
def track(body: TrackIn, db: DB):
    db.add(SiteEvent(**body.model_dump()))
    db.commit()


def _top(db: Session, col, since, kind: str | None = None, limit: int = 8):
    q = select(col, func.count()).where(SiteEvent.at >= since, col.is_not(None))
    if kind:
        q = q.where(SiteEvent.kind == kind)
    rows = db.execute(q.group_by(col).order_by(func.count().desc()).limit(limit)).all()
    return [{"name": r[0], "count": r[1]} for r in rows]


@router.get("/api/hr/analytics")
def analytics(db: DB, days: Annotated[int, Query(ge=1, le=365)] = 30):
    since = utcnow() - timedelta(days=days)
    base = [SiteEvent.at >= since]
    views = db.scalar(select(func.count()).where(*base, SiteEvent.kind == "pageview")) or 0
    visitors = db.scalar(select(func.count(func.distinct(SiteEvent.visitor_id))).where(*base)) or 0
    sessions = db.scalar(select(func.count(func.distinct(SiteEvent.session_id))).where(*base)) or 0
    clicks = db.scalar(select(func.count()).where(*base, SiteEvent.kind == "click")) or 0
    role_clicks = db.scalar(select(func.count(func.distinct(SiteEvent.visitor_id))).where(*base, SiteEvent.kind == "pageview", SiteEvent.path == "/apply")) or 0
    apply_starts = db.scalar(select(func.count(func.distinct(SiteEvent.visitor_id))).where(*base, SiteEvent.kind == "apply")) or 0

    # visits per day (unique visitors), oldest first
    day = func.date(SiteEvent.at)
    per_day = db.execute(select(day, func.count(func.distinct(SiteEvent.visitor_id)), func.count()).where(*base, SiteEvent.kind == "pageview").group_by(day).order_by(day)).all()

    apps = db.scalars(select(Application).where(Application.created_at >= since)).all()
    funnel = [
        {"step": "Visitors", "count": visitors},
        {"step": "Opened the job form", "count": role_clicks},
        {"step": "Clicked Submit", "count": apply_starts},
        {"step": "Applied (resume uploaded)", "count": len(apps)},
        {"step": "Shortlisted (resume match)", "count": sum(1 for a in apps if a.screening_decision == "proceed")},
        {"step": "Interview booked", "count": sum(1 for a in apps if a.stage != "screened")},
        {"step": "Round 1 done", "count": sum(1 for a in apps if _round_reached(a.stage) >= 2 or a.stage == "r1_done")},
        {"step": "Round 2 done", "count": sum(1 for a in apps if _round_reached(a.stage) >= 3 or a.stage == "r2_done")},
        {"step": "Selected", "count": sum(1 for a in apps if a.final_decision == "selected")},
    ]
    totals = {
        "candidates": db.scalar(select(func.count()).select_from(Candidate)) or 0,
        "applications": db.scalar(select(func.count()).select_from(Application)) or 0,
        "selected": db.scalar(select(func.count()).where(Application.final_decision == "selected")) or 0,
        "rejected": db.scalar(select(func.count()).where(Application.final_decision == "rejected")) or 0,
    }
    recent = db.execute(select(SiteEvent).where(*base).order_by(SiteEvent.at.desc()).limit(25)).scalars().all()
    return {
        "days": days,
        "totals": totals,
        "visits": {"pageviews": views, "visitors": visitors, "sessions": sessions, "clicks": clicks},
        "per_day": [{"day": str(r[0]), "visitors": r[1], "pageviews": r[2]} for r in per_day],
        "funnel": funnel,
        "sources": _top(db, SiteEvent.source, since, "pageview"),
        "devices": _top(db, SiteEvent.device, since, "pageview"),
        "browsers": _top(db, SiteEvent.browser, since, "pageview"),
        "systems": _top(db, SiteEvent.os, since, "pageview"),
        "pages": _top(db, SiteEvent.path, since, "pageview", 10),
        "clicked": _top(db, SiteEvent.target, since, "click", 12),
        "roles_applied_for": _top(db, SiteEvent.target, since, "apply", 10),
        "recent": [{"at": e.at.isoformat(), "kind": e.kind, "path": e.path, "target": e.target, "source": e.source, "device": e.device, "browser": e.browser, "os": e.os, "visitor": e.visitor_id[:6]} for e in recent],
    }

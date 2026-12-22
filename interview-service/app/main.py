"""AI interview service — phase 1: LiveKit rooms and access tokens.

Run:  uvicorn app.main:app --port 8000      (from interview-service/, with .env filled in)

Every /api route is server-to-server: the Next.js backend calls it with X-Internal-Key after it has
authorised the candidate or recruiter. Browsers never call this service directly and never see the
LiveKit API secret; they only receive a short-lived, single-room token.
"""

from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from livekit import api
from pydantic import BaseModel, Field

from .config import Settings, get_settings
from .db import session_scope
from .livekit_rooms import INTERVIEW_ID, Role, RoomError, RoomManager, issue_token, room_name
from .admin_api import router as admin_router
from .analytics_api import router as analytics_router
from .hr_accounts_api import router as hr_accounts_router
from .scheduling_api import router as scheduling_router, send_due_result_mails, send_due_round2_invites
from .security import Internal

log = logging.getLogger("interview.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    client = api.LiveKitAPI(settings.livekit_url, settings.livekit_api_key, settings.livekit_api_secret.get_secret_value())
    app.state.rooms = RoomManager(settings, client)
    log.info("interview service started livekit=%s", settings.livekit_url)
    stop = threading.Event()

    def invite_loop() -> None:  # every 5 minutes: send the Round 2 mails that are due
        while not stop.wait(300):
            try:
                with session_scope() as db:
                    n = send_due_round2_invites(db, settings)
                    if n:
                        log.info("sent %d Round 2 invite mail(s)", n)
                    r = send_due_result_mails(db, settings)
                    if r:
                        log.info("sent %d result mail(s)", r)
            except Exception:
                log.exception("Round 2 invite sweep failed")

    threading.Thread(target=invite_loop, name="round2-invites", daemon=True).start()
    try:
        yield
    finally:
        stop.set()
        await client.aclose()


app = FastAPI(title="AI Interview Service", version="0.2.0", lifespan=lifespan)
app.include_router(scheduling_router)
app.include_router(admin_router)
app.include_router(analytics_router)
app.include_router(hr_accounts_router)

if _cors := get_settings().cors_origins:
    app.add_middleware(CORSMiddleware, allow_origins=_cors, allow_methods=["GET", "POST"], allow_headers=["*"])


# ---------- dependencies ----------

def room_manager(request: Request) -> RoomManager:
    return request.app.state.rooms


Rooms = Annotated[RoomManager, Depends(room_manager)]


@app.exception_handler(RoomError)
async def _room_error(_: Request, exc: RoomError):
    return JSONResponse(status_code=502, content={"detail": f"LiveKit error: {exc}"})


# ---------- schemas ----------

InterviewId = Annotated[str, Field(pattern=INTERVIEW_ID.pattern, description="Interview id from the booking")]


class RoomRequest(BaseModel):
    interview_id: InterviewId


class RoomResponse(BaseModel):
    room: str
    sid: str
    empty_timeout: int
    max_participants: int


class TokenRequest(BaseModel):
    interview_id: InterviewId
    role: Role
    name: Annotated[str, Field(min_length=1, max_length=80)]


class TokenResponse(BaseModel):
    url: str
    token: str
    room: str
    identity: str
    expires_at: datetime


class CloseResponse(BaseModel):
    room: str
    closed: bool


# ---------- routes ----------

@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/health/livekit", dependencies=[Internal])
async def health_livekit(rooms: Rooms, settings: Annotated[Settings, Depends(get_settings)]):
    active = await rooms.ping()
    return {"livekit": "ok", "url": settings.browser_url, "active_rooms": active}


@app.post("/api/interview/create-room", response_model=RoomResponse, dependencies=[Internal])
async def create_room(body: RoomRequest, rooms: Rooms):
    r = await rooms.ensure_room(body.interview_id)
    return RoomResponse(room=r.name, sid=r.sid, empty_timeout=r.empty_timeout, max_participants=r.max_participants)


@app.post("/api/interview/generate-token", response_model=TokenResponse, dependencies=[Internal])
async def generate_token(body: TokenRequest, rooms: Rooms, settings: Annotated[Settings, Depends(get_settings)]):
    # Make sure the room exists with our timeouts/limits before anyone joins
    # (otherwise LiveKit would auto-create it with server defaults).
    await rooms.ensure_room(body.interview_id)
    t = issue_token(settings, body.interview_id, body.role, body.name)
    log.info("token issued room=%s role=%s identity=%s", t.room, body.role.value, t.identity)
    return TokenResponse(url=t.url, token=t.token, room=t.room, identity=t.identity, expires_at=t.expires_at)


@app.post("/api/interview/close-room", response_model=CloseResponse, dependencies=[Internal])
async def close_room(body: RoomRequest, rooms: Rooms, settings: Annotated[Settings, Depends(get_settings)]):
    closed = await rooms.close_room(body.interview_id)
    return CloseResponse(room=room_name(settings, body.interview_id), closed=closed)


@app.get("/api/interview/room/{interview_id}", dependencies=[Internal])
async def room_status(interview_id: str, rooms: Rooms):
    if not INTERVIEW_ID.fullmatch(interview_id):
        raise HTTPException(422, "invalid interview id")
    s = await rooms.room_status(interview_id)
    if s is None:
        raise HTTPException(404, "room not active")
    return s

"""LiveKit room lifecycle and access tokens (server side only — the API secret never leaves this process)."""

from __future__ import annotations

import json
import logging
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum

import aiohttp
from livekit import api

from .config import Settings

log = logging.getLogger("interview.livekit")

INTERVIEW_ID = re.compile(r"^[A-Za-z0-9_-]{6,64}$")


class Role(StrEnum):
    candidate = "candidate"  # publishes camera + microphone, hears the AI interviewer
    observer = "observer"  # recruiter watching live: hidden, subscribe-only


@dataclass(frozen=True)
class IssuedToken:
    token: str
    url: str
    room: str
    identity: str
    expires_at: datetime


class RoomError(Exception):
    """LiveKit refused or failed a room operation."""


# Network-level failures talking to LiveKit (DNS, refused connection, timeout).
NETWORK_ERRORS = (aiohttp.ClientError, TimeoutError)


def room_name(settings: Settings, interview_id: str) -> str:
    """One room per interview. Interview ids are random, so room names are unique and unguessable."""
    if not INTERVIEW_ID.fullmatch(interview_id):
        raise ValueError("invalid interview id")
    return f"{settings.room_prefix}-{interview_id}"


def issue_token(settings: Settings, interview_id: str, role: Role, name: str) -> IssuedToken:
    """Short-lived token scoped to exactly one room, with the least permissions the role needs."""
    room = room_name(settings, interview_id)
    if role is Role.candidate:
        # Fixed identity: if the same candidate connects twice, LiveKit drops the older connection.
        identity = f"candidate-{interview_id}"
        ttl = settings.token_ttl_seconds
        grants = api.VideoGrants(
            room_join=True,
            room=room,
            can_publish=True,
            can_publish_sources=["camera", "microphone"],  # no screen share
            can_subscribe=True,  # to hear the AI interviewer (phase 4)
            can_publish_data=False,
            can_update_own_metadata=False,
        )
    else:
        identity = f"observer-{secrets.token_hex(4)}"
        ttl = settings.observer_token_ttl_seconds
        grants = api.VideoGrants(
            room_join=True,
            room=room,
            can_publish=False,
            can_subscribe=True,
            can_publish_data=False,
            hidden=True,  # the candidate never sees recruiters who watch
        )

    token = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret.get_secret_value())
        .with_identity(identity)
        .with_name(name)
        .with_ttl(timedelta(seconds=ttl))
        .with_attributes({"role": role.value, "interview_id": interview_id})
        .with_grants(grants)
        .to_jwt()
    )
    return IssuedToken(
        token=token,
        url=settings.browser_url,
        room=room,
        identity=identity,
        expires_at=datetime.now(UTC) + timedelta(seconds=ttl),
    )


class RoomManager:
    """Thin wrapper over LiveKit's RoomService with idempotent create/close."""

    def __init__(self, settings: Settings, client: api.LiveKitAPI):
        self.settings = settings
        self.client = client

    async def ensure_room(self, interview_id: str) -> api.Room:
        name = room_name(self.settings, interview_id)
        try:
            # CreateRoom is idempotent: an existing room with this name is returned as is.
            room = await self.client.room.create_room(
                api.CreateRoomRequest(
                    name=name,
                    empty_timeout=self.settings.room_empty_timeout_seconds,
                    departure_timeout=self.settings.room_departure_timeout_seconds,
                    max_participants=self.settings.room_max_participants,
                    metadata=json.dumps({"interview_id": interview_id}),
                )
            )
        except api.TwirpError as e:
            log.error("create_room failed room=%s code=%s msg=%s", name, e.code, e.message)
            raise RoomError(e.message) from e
        except NETWORK_ERRORS as e:
            log.error("create_room: LiveKit unreachable room=%s err=%r", name, e)
            raise RoomError("LiveKit server unreachable") from e
        log.info("room ready room=%s sid=%s", name, room.sid)
        return room

    async def close_room(self, interview_id: str) -> bool:
        """Disconnects everyone and deletes the room. Returns False if it was already gone."""
        name = room_name(self.settings, interview_id)
        try:
            await self.client.room.delete_room(api.DeleteRoomRequest(room=name))
        except api.TwirpError as e:
            if e.code == api.TwirpErrorCode.NOT_FOUND:
                log.info("close_room: already closed room=%s", name)
                return False
            log.error("delete_room failed room=%s code=%s msg=%s", name, e.code, e.message)
            raise RoomError(e.message) from e
        except NETWORK_ERRORS as e:
            log.error("delete_room: LiveKit unreachable room=%s err=%r", name, e)
            raise RoomError("LiveKit server unreachable") from e
        log.info("room closed room=%s", name)
        return True

    async def room_status(self, interview_id: str) -> dict | None:
        name = room_name(self.settings, interview_id)
        try:
            rooms = await self.client.room.list_rooms(api.ListRoomsRequest(names=[name]))
            if not rooms.rooms:
                return None
            parts = await self.client.room.list_participants(api.ListParticipantsRequest(room=name))
        except api.TwirpError as e:
            raise RoomError(e.message) from e
        except NETWORK_ERRORS as e:
            raise RoomError("LiveKit server unreachable") from e
        r = rooms.rooms[0]
        return {
            "room": r.name,
            "sid": r.sid,
            "num_participants": r.num_participants,
            "participants": [{"identity": p.identity, "tracks": len(p.tracks)} for p in parts.participants],
        }

    async def ping(self) -> int:
        """Verifies URL + credentials by listing rooms; returns the number of active rooms."""
        try:
            return len((await self.client.room.list_rooms(api.ListRoomsRequest())).rooms)
        except api.TwirpError as e:
            raise RoomError(f"{e.code}: {e.message}") from e
        except NETWORK_ERRORS as e:
            raise RoomError(f"LiveKit server unreachable: {e!r}") from e

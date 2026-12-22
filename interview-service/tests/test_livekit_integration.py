"""End-to-end against a real LiveKit server (Cloud or `livekit-server --dev`), using the values in .env.

    LIVEKIT_INTEGRATION=1 python -m pytest tests/test_livekit_integration.py -v

What it proves: credentials work, rooms are created with our limits, a candidate token can publish
camera video that a hidden observer receives, the observer is invisible to the candidate, the
candidate cannot publish a screen share, and closing the room disconnects everyone.

The test publishes generated frames because CI has no camera — this is test-only, never used by the app.
"""

import asyncio
import os
import secrets

import pytest

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(os.getenv("LIVEKIT_INTEGRATION") != "1", reason="set LIVEKIT_INTEGRATION=1 to run against a LiveKit server"),
]


async def _scenario(settings):
    from livekit import api, rtc

    from app.livekit_rooms import Role, RoomManager, issue_token

    interview_id = f"itest_{secrets.token_hex(4)}"
    client = api.LiveKitAPI(settings.livekit_url, settings.livekit_api_key, settings.livekit_api_secret.get_secret_value())
    rooms = RoomManager(settings, client)
    candidate, observer = rtc.Room(), rtc.Room()
    try:
        await rooms.ping()
        room = await rooms.ensure_room(interview_id)
        assert room.name == f"{settings.room_prefix}-{interview_id}"
        assert room.max_participants == settings.room_max_participants
        assert room.empty_timeout == settings.room_empty_timeout_seconds

        cand_tok = issue_token(settings, interview_id, Role.candidate, "Integration Candidate")
        obs_tok = issue_token(settings, interview_id, Role.observer, "Integration Observer")

        # Observer joins first and waits for the candidate's camera.
        got_video = asyncio.Event()
        received = {}

        @observer.on("track_subscribed")
        def _on_track(track, publication, participant):
            if track.kind == rtc.TrackKind.KIND_VIDEO:
                received["identity"] = participant.identity
                received["source"] = publication.source
                got_video.set()

        await observer.connect(obs_tok.url, obs_tok.token)

        # Candidate joins and publishes a camera track.
        await candidate.connect(cand_tok.url, cand_tok.token)
        source = rtc.VideoSource(320, 240)
        track = rtc.LocalVideoTrack.create_video_track("camera", source)
        await candidate.local_participant.publish_track(track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_CAMERA))
        frame = rtc.VideoFrame(320, 240, rtc.VideoBufferType.RGBA, bytes(320 * 240 * 4))

        async def pump():
            while True:
                source.capture_frame(frame)
                await asyncio.sleep(1 / 15)

        pumping = asyncio.create_task(pump())
        try:
            await asyncio.wait_for(got_video.wait(), timeout=15)
        finally:
            pumping.cancel()

        assert received["identity"] == cand_tok.identity
        assert received["source"] == rtc.TrackSource.SOURCE_CAMERA
        # Hidden observer is invisible to the candidate.
        assert obs_tok.identity not in candidate.remote_participants

        status = await rooms.room_status(interview_id)
        assert status is not None
        assert cand_tok.identity in [p["identity"] for p in status["participants"]]

        # Screen share is not among the candidate's allowed sources.
        screen = rtc.LocalVideoTrack.create_video_track("screen", rtc.VideoSource(320, 240, is_screencast=True))
        with pytest.raises(Exception):
            await asyncio.wait_for(
                candidate.local_participant.publish_track(screen, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_SCREENSHARE)),
                timeout=5,
            )
        after = await rooms.room_status(interview_id)
        cand = next(p for p in after["participants"] if p["identity"] == cand_tok.identity)
        assert cand["tracks"] == 1  # only the camera track exists on the server

        # Closing the room disconnects everyone.
        disconnected = asyncio.Event()
        candidate.on("disconnected", lambda *_: disconnected.set())
        assert await rooms.close_room(interview_id) is True
        await asyncio.wait_for(disconnected.wait(), timeout=10)
        assert await rooms.room_status(interview_id) is None
        assert await rooms.close_room(interview_id) is False  # idempotent
    finally:
        await candidate.disconnect()
        await observer.disconnect()
        try:
            await rooms.close_room(interview_id)
        except Exception:
            pass
        await client.aclose()


def test_video_room_end_to_end():
    from app.config import get_settings

    get_settings.cache_clear()
    asyncio.run(_scenario(get_settings()))

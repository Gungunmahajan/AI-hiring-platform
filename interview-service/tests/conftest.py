"""Test settings. Unit tests never touch the network; the integration test reads real values from .env."""

import os

import pytest

INTEGRATION = os.getenv("LIVEKIT_INTEGRATION") == "1"

if not INTEGRATION:
    # Fixed fake values so unit tests are hermetic (environment variables override .env).
    os.environ.update(
        LIVEKIT_URL="ws://localhost:7880",
        LIVEKIT_API_KEY="test-key",
        LIVEKIT_API_SECRET="test-secret-that-is-long-enough-for-hs256-signing",
        INTERNAL_API_KEY="i" * 40,
        LIVEKIT_PUBLIC_URL="",
        JOIN_TOKEN_SECRET="j" * 40,
        APP_ENV="test",
        DATABASE_URL="sqlite://",
    )


@pytest.fixture
def settings():
    from app.config import get_settings

    get_settings.cache_clear()
    return get_settings()

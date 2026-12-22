# Interview service (Python / FastAPI)

Backend for the AI interview room. Covers LiveKit rooms and tokens, plus interview scheduling, emailed join links and reminders (below).
The Next.js app (`../`) stays the frontend and the candidate-facing API; it calls this service
server-to-server. The LiveKit API secret lives **only** here.

```
Browser ──(session token)──▶ Next.js /api/interviews/:id/rtc ──(X-Internal-Key)──▶ FastAPI ──▶ LiveKit Cloud
   ▲                                                                                  │
   └──────────── short-lived, single-room JWT (camera + mic only) ◀───────────────────┘
Browser ═══════════════════ WebRTC media (wss://<project>.livekit.cloud) ═══════════════════
```

## Files

| File | What it does |
|---|---|
| `app/config.py` | Typed settings from env / `.env` (pydantic-settings). Secrets are `SecretStr`, so they never get logged. Validates the URL, the TTLs (60–3600 s) and the internal key (at least 32 chars). |
| `app/livekit_rooms.py` | `room_name()`: one room per interview, `interview-<id>`, with the id validated. `issue_token()` mints role-scoped tokens. `RoomManager` creates rooms idempotently (empty/departure timeouts, max participants), closes rooms (no error if already gone), reports room status and pings LiveKit. LiveKit and network errors become `RoomError`. |
| `app/main.py` | FastAPI app and routes, the internal-key check (`hmac.compare_digest`), a LiveKit client opened and closed with the app, error mapping (LiveKit failure → 502) and logging. |
| `tests/test_tokens.py` | Token claims: correct room, identity, TTL, least-privilege grants, and the signature. |
| `tests/test_api.py` | API auth (401 without the key), input validation (422), room lifecycle and error mapping, with a fake LiveKit. |
| `tests/test_livekit_integration.py` | Real LiveKit server. A candidate publishes video and a hidden observer receives it. The observer stays invisible, screen share is refused, and closing the room disconnects everyone. Skipped unless `LIVEKIT_INTEGRATION=1`. |
| `requirements.txt` / `requirements-dev.txt` | Runtime / test dependencies (see below). |
| `.env.example` | Every setting, with no real values. |

### Dependencies

- `fastapi`, `uvicorn[standard]`: HTTP API and ASGI server.
- `pydantic-settings`: typed configuration from environment variables.
- `livekit-api`: the official LiveKit **server** SDK (AccessToken, RoomService).
- Dev only:
  - `pytest`, `httpx`: tests and FastAPI's TestClient.
  - `livekit`: the official LiveKit **realtime** SDK. The integration test uses it to join as a participant; Phase 4's AI agent will build on it.

Next.js side: `livekit-server-sdk` was **removed**. Tokens now come from this service. `livekit-client` (browser SDK) stays.

## API (phase 1)

All `/api/*` routes need the header `X-Internal-Key: <INTERNAL_API_KEY>`. Only the Next.js server calls them.

| Method | Path | Body | Result |
|---|---|---|---|
| GET | `/health` | none | `{status:"ok"}`, public liveness check |
| GET | `/health/livekit` | none | Checks the LiveKit URL and credentials by listing rooms |
| POST | `/api/interview/create-room` | `{interview_id}` | Creates the interview's room, or returns it if it already exists |
| POST | `/api/interview/generate-token` | `{interview_id, role: candidate\|observer, name}` | `{url, token, room, identity, expires_at}`; also ensures the room exists |
| POST | `/api/interview/close-room` | `{interview_id}` | Disconnects everyone and deletes the room (`closed:false` if it was already gone) |
| GET | `/api/interview/room/{interview_id}` | none | Active room and participants (404 when not active) |

**Token rules:**
- Candidate:
  - identity `candidate-<id>`, fixed, so a second connection replaces the first;
  - can publish **camera and microphone only** (no screen share);
  - can subscribe (needed for the AI voice in phase 4);
  - no data channel and no admin rights.
- Observer (recruiter):
  - `hidden`, so the candidate never sees them;
  - subscribe-only, with a random identity.
- Both tokens expire after 10 minutes by default. The token is only needed to *join*; once connected, LiveKit renews the session itself.

**Room rules:**
- The room is created before anyone joins, with:
  - an empty timeout of 300 s (it closes if nobody joins);
  - a departure timeout of 120 s (it closes after the last person leaves);
  - at most 6 participants.
- The Next.js app calls `close-room` when an interview ends or is terminated.

## Setup

**Requirements:** Python 3.11 or newer (tested on 3.14).

```powershell
cd C:\Users\mahaj\llm_nians\ai-hiring-platform\interview-service
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env      # then fill it in (see below)
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8100
```

**LiveKit Cloud:**
1. Create a project at https://cloud.livekit.io.
2. Under **Settings → Keys**, create an API key.
3. Put these in `.env`:
   - `LIVEKIT_URL=wss://<project>.livekit.cloud`
   - `LIVEKIT_API_KEY=...`
   - `LIVEKIT_API_SECRET=...`

**Local LiveKit instead of Cloud:** run `livekit-server --dev` and use `ws://localhost:7880` / `devkey` / `secret`. The protocol is the same as Cloud.

Generate the internal key with `python -c "import secrets;print(secrets.token_urlsafe(32))"` and put it in both places:
- `INTERNAL_API_KEY` in this `.env`
- `INTERVIEW_SERVICE_KEY` in `../.env.local`, together with `INTERVIEW_SERVICE_URL=http://127.0.0.1:8100`

Restart `npm run dev` after changing `.env.local` if it doesn't reload by itself.

## Tests

```powershell
.venv\Scripts\python -m pytest -q                                   # unit tests, no network
$env:LIVEKIT_INTEGRATION="1"; .venv\Scripts\python -m pytest tests/test_livekit_integration.py -v   # real LiveKit (uses .env)
```

## Verify the video room (phase 1)

1. Start three things:
   - LiveKit: Cloud, or `livekit-server --dev`;
   - this service, on port 8100;
   - `npm run dev`, on port 3000.
2. Check LiveKit is reachable with `curl http://127.0.0.1:8100/health/livekit -H "X-Internal-Key: <key>"`. It should return `{"livekit":"ok",...}`.
3. Create an interview you can join immediately. This works in development only:
   `curl -X POST http://localhost:3000/api/dev/interviews -H "Content-Type: application/json" -d "{}"`
   The response gives `roomUrl`, `accessCode` and `watchUrl`.
4. In **Chrome**, open `http://localhost:3000<roomUrl>`, enter the code, allow the camera and mic, pass the device checks and click **Join**. The top bar should show "● Video link live".
5. In a **second window**, open `http://localhost:3000<watchUrl>`. You should see your camera live and hear your mic. The candidate can't see this observer.
6. Optionally, see who is in the room with `GET http://127.0.0.1:8100/api/interview/room/<id>`. It lists `candidate-<id>` with 2 tracks and the observer.
7. End the interview in the room. The LiveKit room is deleted, the watch page shows "Candidate left", and `/api/interview/room/<id>` returns 404.

## Scheduling, email, join links and reminders

This is what a candidate goes through. The service is the source of truth for bookings (PostgreSQL via SQLAlchemy).

```
/interview/book ──▶ POST /api/interviews ──▶ service: validate slot ─▶ save booking + interview + join token + reminders
      │ (same-page modal only after the 201)                                   │
      ▼                                                                        ▼ SMTP
 candidate's inbox ◀── "Your AI Interview Has Been Scheduled" (unique link) ◀──┘
      │
      ▼ /interview/join/<interview id>/<token>   (service checks token, candidate, booking, window, revoked/expired)
 room lobby (consent) ─▶ system check ─▶ /start (token checked again + mark-started) ─▶ LiveKit room
```

| File | What it does |
|---|---|
| `app/models.py` | All tables: `Candidate`, `Job`, `JobDescription` (versioned), `InterviewAvailability`, `Interview`, `InterviewBooking`, `InterviewToken`, `InterviewReminder`, `EmailLog`, plus the interview-content tables (`InterviewQuestion`, `CandidateAnswer`, `InterviewEvaluation`, `InterviewTranscript`, `InterviewReport`) and `SecurityEvent`. |
| `app/scheduling.py` | Availability windows → slots; create / reschedule / cancel; resume storage. |
| `app/tokens.py` | Join tokens: HMAC-derived, only the SHA-256 is stored; revoke on reschedule/cancel; `check_join()`. |
| `app/emailer.py` | SMTP sender + the confirmation / reminder / cancellation templates (HTML + text + `.ics`). |
| `app/notifications.py` | Sends emails with retries; reminder claiming so nothing is sent twice. |
| `app/reminders.py` | Plans the 24 h and 30 min reminders per booking version; cancels them. |
| `app/celery_app.py` | Celery app + beat schedule (runs `dispatch_notifications` every minute). |
| `app/scheduling_api.py` | The internal API the Next.js server calls. |
| `app/cli.py` | `add-window`, `seed-windows`, `dispatch`, `test-email`. |
| `alembic/` | Migrations (`0001` creates everything). |

**No double bookings** (three layers): only published slots are accepted; the availability row is locked (`SELECT … FOR UPDATE`) while a booking is written; and a partial unique index `(availability_id, starts_at) WHERE status='confirmed'` makes the database refuse a second booking. A second index stops one candidate holding two active bookings for the same job.

**Reminders** are rows in `interview_reminders` (one per offset per booking version). Celery beat runs every minute and sends what is due, so a reschedule or cancellation just updates rows: old reminders become `cancelled`, new ones are planned. A reminder is *claimed* (`sending`) before the SMTP call, so two workers can't both send it. If a worker dies mid-send, the claim is marked `failed` and never re-sent (no duplicates). Booked less than 24 h ahead → the 24 h reminder is `skipped`.

**Join links** (`/interview/join/<id>/<token>`): 256-bit token, valid until the join window closes (start + 30 min), revoked when the interview is rescheduled or cancelled. Joining opens 10 minutes before the start. A wrong token, a wrong interview id or a mismatched candidate all return the same bare `invalid` and are logged as `SecurityEvent`s (with IP and user agent).

**Email failures**: the booking is kept. The confirmation is retried with backoff (1, 2, 4 … minutes, max 5 attempts) by the beat loop; the booking page tells the candidate it is retrying. Every attempt is in `email_log`.

### Setup

```powershell
cd C:\Users\mahaj\llm_nians\ai-hiring-platform\interview-service
.venv\Scripts\python -m pip install -r requirements-dev.txt
docker compose up -d                                  # PostgreSQL on 5433 + Redis on 6379
copy .env.example .env                                # fill in JOIN_TOKEN_SECRET, SMTP_*, EMAIL_FROM …
.venv\Scripts\alembic upgrade head                    # create the tables
.venv\Scripts\python -m app.cli seed-windows --days 14 --start 09:00 --end 18:00 --tz Asia/Kolkata
.venv\Scripts\python -m app.cli test-email --to you@example.com
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8100
.venv\Scripts\celery -A app.celery_app worker --pool=solo -l info
.venv\Scripts\celery -A app.celery_app beat -l info
```

Without Docker: any PostgreSQL 14+ and Redis 6+ work. Set `DATABASE_URL` / `REDIS_URL`. Recruiter availability is managed with `app.cli add-window` / `seed-windows` or the `/api/scheduling/availability` endpoints (there is no recruiter UI or login yet).

For email use any SMTP provider (SendGrid: host `smtp.sendgrid.net`, user `apikey`). `APP_ENV=production` refuses `EMAIL_BACKEND=console` and SQLite. For a local mail catcher, run `python -m aiosmtpd -n -l 127.0.0.1:1025` with `SMTP_SECURITY=none`.

### Not done yet (see the roadmap below)

- Questions are still generated from the **JD only** (`src/lib/interviewAI.ts`); the resume is stored but not yet used.
- The interview-content tables exist, but the room still writes answers and events to `data/interviews.json`. Moving them to PostgreSQL and the AI interviewer agent are the next phases.
- No recruiter login: the HR pages and the `/api/scheduling/*` admin endpoints are protected only by the internal key (server-side).

## Roadmap

| Phase | Work | Main changes |
|---|---|---|
| **1 ✅** | LiveKit connection and basic video room | This service; Next.js `rtc`/`watch` routes use it; rooms closed on end |
| 2 | Secure tokens and candidate authentication | PostgreSQL (Docker) + SQLAlchemy + Alembic. Candidate magic-link/OTP login, bound to the booking and checked against the booking time window. Recruiter/admin accounts and roles (HR pages are **open today**). Move `start`/`join` into this service. |
| 3 | Custom interview room UI | Add AI interviewer avatar/voice area and live transcript panel to the existing dark-navy room; full-screen and network indicators already exist. |
| 4 | Python AI interviewer agent | `livekit-agents` worker that joins `interview-<id>` with an agent token, keeps the interview context and ends the interview gracefully. |
| 5 | Speech-to-text and AI voice | STT and TTS plugins in the agent; captions streamed to the room UI; replaces the browser Web Speech API. |
| 6 | Resume- and JD-based questions | Store the parsed resume with the application (today the resume is screened but not saved). Generate questions from resume + JD with Claude. |
| 7 | Answer evaluation and reports | Rubric-based scoring with evidence, saved in the DB. Recruiter report. Recommendations only; nobody is rejected automatically. |
| 8 | Security events and testing | Move proctoring events to the DB. Recording only with explicit consent (LiveKit Egress to private storage). Role-based access to recordings and transcripts. Load and E2E tests. |

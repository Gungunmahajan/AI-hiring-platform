# AI Recruit — AI-Powered Recruitment & Interview Platform

> Hiring with candor. Not just AI that interviews candidates. AI that understands candidates, evaluates their skills with evidence
> and helps recruiters make better hiring decisions.

**Flow:** Job creation → **AI resume screening (role match)** → AI interview → answer evaluation → HR selection.

This folder is the starting point: the company website and the candidate **starting form**
(job listing → apply → resume screening → result → details → submit).

## Run it

```powershell
cd C:\Users\mahaj\llm_nians\ai-hiring-platform
npm install
npm run dev
```

Open http://localhost:3000. In VS Code: **File → Open Folder → `ai-hiring-platform`**, then press **F5** (“Next.js: dev server”).

## Folder structure

```
ai-hiring-platform/
├─ .vscode/                     VS Code settings, recommended extensions, F5 launch
├─ public/                      static files (images, logos)
└─ src/
   ├─ app/
   │  ├─ page.tsx               landing page (hero, workflow, features, why us)
   │  ├─ layout.tsx             fonts, navbar, footer
   │  ├─ globals.css            brand colours + animations (Tailwind v4)
   │  ├─ jobs/page.tsx          open roles
   │  ├─ jobs/[id]/apply/       starting form: upload → screening → result → details → submit
   │  └─ api/screen/route.ts    POST resume → text extraction (PDF/DOCX) → role-match result
   ├─ components/               Navbar, Footer, Logo, Icons
   └─ lib/
      ├─ jobs.ts                job data (later: from database / HR dashboard)
      └─ screening.ts           explainable screening engine (skills, evidence, experience, alternatives)
```

## Screening rules (v0)

| Score  | Decision                                   |
| ------ | ------------------------------------------ |
| ≥ 80%  | Proceed to AI interview                    |
| 60–79% | HR review                                  |
| < 60%  | Not a role match → reasons, tips, better-fit roles; candidate can still submit for HR review |

Score = required skills 60% + bonus skills 20% + experience 20%. A missing mandatory skill never auto-proceeds.
Thresholds are illustrative — calibrate on real data. The engine is rule-based today; swap in an LLM
(OpenAI / Claude / Gemini) inside `screenResume()` while keeping the same `ScreeningResult` shape.

## AI interview room

**Flow:** shortlisted candidate → `/interview/book` (own scheduling page; the booking is stored by the Python service and a confirmation email is sent) → emailed link `/interview/join/[id]/[token]` (validated) → `/interview/room/[id]`: rules + consent →
**device setup** → proctored AI interview → HR sees the report at `/hr/interviews`.

- **Device setup** (`room/[id]/DeviceSetup.tsx`, helpers in `src/lib/media.ts`): live camera preview, camera on/off, camera /
  microphone / speaker selection (`enumerateDevices`, `setSinkId` where supported), live mic level, 3-second record-and-play-back
  mic test, speaker test sound + volume, permission status with per-browser instructions, internet latency (`/api/ping`),
  WebRTC STUN reachability, environment checks. "Join" stays disabled until required checks pass; joining enters full screen.
- **Voice-only:** HR approves it per interview on the report page; only then can the candidate pick "Voice only" (server-enforced).
- **In the room** (dark navy): mute/unmute, camera on/off (counts as a warning), live captions (AI speech + your voice),
  settings panel with device switching, AI voice volume and speaker test, connection-quality badge, automatic fallback when a
  device is unplugged, reconnect overlay + answer retry when offline, rejoin after reload (same browser only), end interview.
  All camera/mic tracks are stopped when the interview ends.
- **LiveKit (real-time media):** the candidate's camera + mic are published to the LiveKit room `interview-<id>`
  (`src/lib/rtc.ts`), which LiveKit reconnects automatically (re-joined up to 5 times after a drop). HR opens **Watch live**
  (`/hr/interviews/[id]/live`) as a hidden, subscribe-only observer. Rooms and tokens come from the **Python interview service**
  (`interview-service/`, FastAPI + official LiveKit SDK) — see [interview-service/README.md](interview-service/README.md) for setup,
  LiveKit Cloud keys, tests, how to verify the video room and the phase roadmap. The LiveKit secret lives only there; this app
  holds `INTERVIEW_SERVICE_URL` + `INTERVIEW_SERVICE_KEY`. Rooms are closed when the interview ends. Without the service the
  interview runs exactly as before, just without the live relay. Dev-only helper: `POST /api/dev/interviews` creates an interview
  you can join immediately (404 in production).

- **Questions from the JD:** `src/lib/interviewAI.ts` generates 6 questions from the job's skills and responsibilities, evaluates every
  answer (relevance, depth, communication) and asks up to 2 adaptive follow-ups. It uses Claude (`claude-opus-5-5`) when
  `ANTHROPIC_API_KEY` is set in `.env.local`, otherwise a local rule-based engine (`AI_ENGINE=local` forces it).
- **System check (must pass to start, re-validated on the server):** desktop Chrome/Edge/Firefox, camera (virtual cameras blocked),
  microphone level, face/lighting, single monitor, no extensions injecting into the page, devtools closed, online, full screen.
- **Proctoring during the interview** (`src/lib/proctor.ts`): tab switch / window blur, full-screen exit, copy/paste/right-click/shortcuts
  blocked, extension DOM injection, devtools, second monitor, camera off/covered, no face (Chrome FaceDetector), virtual camera,
  bulk text insertion, PrintScreen. Severity is decided by the server (`EVENT_SEVERITY`): **3 warnings end the interview**;
  devtools or a virtual camera end it immediately.
- **AI protection:** room locked to one browser (session token), access code, join window (10 min early → 30 min late), one question
  at a time with server-side timers, prompt-injection detection in answers (score capped), AI-text and typing-speed flags,
  integrity score in the report.
- Data is stored in `data/interviews.json` (git-ignored) — swap `src/lib/interviewStore.ts` for PostgreSQL later.

Limits to know: a web page can't list installed extensions — it detects the ones that touch the page (which AI helpers must do);
a second device (phone) can't be detected; HR pages have no auth yet; booked interviews are admitted only by the emailed link token (the 6-digit access code is used only by the dev helper).

## Next steps (roadmap)

1. HR dashboard: create jobs, screening queue, candidate profile with evidence
2. Database (PostgreSQL) + file storage (S3 / Cloudinary) for applications and resumes
3. Auth (NextAuth: Google / Microsoft) for HR and candidates
4. LLM-based screening + AI interview (JD-based questions, adaptive follow-ups)
5. Answer evaluation (technical / problem-solving / communication with evidence)
6. Analytics: hiring funnel, most-missing skills, job-wise candidate quality

## Connecting any job form (intake API)

Your job form calls this from its **server** when a candidate applies (never from the browser: the key is a secret).

```
POST /api/intake/applications
X-Api-Key: <INTAKE_API_KEY>
Content-Type: application/json

{
  "job": { "id": "optional-stable-id", "title": "Data Engineer", "company": "Nians", "location": "Mohali",
           "employmentType": "Full-time", "description": "…job description…",
           "requiredSkills": ["Python", "SQL"], "preferredSkills": [] },
  "candidate": { "name": "Priya Verma", "email": "priya@example.com", "phone": "+91 98111 11111" },
  "resumeText": "…resume text…"
}
```

For a resume file send `multipart/form-data` with a `payload` field (the JSON above without `resumeText`) and a `resume` file (PDF, DOCX or TXT).

The resume is screened against the job description. Response: `{ ref, decision, score, eligible, message, reasons, scheduleUrl }`.

- `decision: "proceed"` → show your **Schedule Interview** button and send the candidate to `scheduleUrl`.
- `"not_matched"` → rejected; no `scheduleUrl`. Show `message`.
- `"hr_review"` → no `scheduleUrl` (needs a human decision, or the JD had no recognisable skills).

If `requiredSkills` is omitted, skills are found in the description text (known skills only: see `SKILL_ALIASES` in `src/lib/screening.ts`).
Env: `INTAKE_API_KEY` (16+ chars), `INTERVIEW_SERVICE_URL`, `INTERVIEW_SERVICE_KEY`, `APPLICATION_TOKEN_SECRET` (production), optional `NEXT_PUBLIC_COMPANY_NAME`.

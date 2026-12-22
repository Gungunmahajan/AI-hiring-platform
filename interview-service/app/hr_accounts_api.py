"""HR accounts: a company's HR signs up / signs in. Server-to-server only (X-Internal-Key); the web app keeps the session."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import time
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import logging

from .config import Settings, get_settings
from .db import get_db
from .models import Company, HrUser
from .emailer import EmailError, OutgoingEmail, _layout, _p, _text, send_email
from .security import Internal

router = APIRouter(prefix="/api/hr/accounts", dependencies=[Internal])
log = logging.getLogger("interview.hr")
DB = Annotated[Session, Depends(get_db)]
Cfg = Annotated[Settings, Depends(get_settings)]


def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${h.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt, h = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(got, bytes.fromhex(h))
    except Exception:
        return False


class SignupIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=120)]
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]
    company: Annotated[str, Field(min_length=2, max_length=160)]
    website: Annotated[str | None, Field(max_length=200)] = None
    size: Annotated[str | None, Field(max_length=32)] = None


class LoginIn(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=1, max_length=128)]


def _view(u: HrUser) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role,
            "company": {"id": u.company.id, "name": u.company.name, "website": u.company.website, "size": u.company.size}}


def _err(msg: str, code: str, status: int):
    return JSONResponse({"detail": msg, "code": code}, status_code=status)


@router.post("/signup", status_code=201)
def signup(body: SignupIn, db: DB):
    email = body.email.lower()
    if db.scalar(select(HrUser).where(HrUser.email == email)) is not None:
        return _err("An account with this email already exists. Please sign in.", "email_taken", 409)
    company = Company(name=body.company.strip(), website=(body.website or "").strip() or None, size=body.size)
    db.add(company)
    db.flush()
    user = HrUser(company_id=company.id, email=email, name=body.name.strip(), password_hash=hash_password(body.password), role="owner")
    db.add(user)
    db.commit()
    db.refresh(user)
    return _view(user)


@router.post("/login")
def login(body: LoginIn, db: DB):
    user = db.scalar(select(HrUser).where(HrUser.email == body.email.lower()))
    # same message and same work for unknown email and wrong password
    ok = verify_password(body.password, user.password_hash if user else hash_password("x"))
    if user is None or not ok:
        return _err("Wrong email or password.", "bad_credentials", 401)
    return _view(user)


@router.get("/{user_id}")
def me(user_id: str, db: DB):
    user = db.get(HrUser, user_id)
    if user is None:
        return _err("Account not found.", "not_found", 404)
    return _view(user)


@router.get("/company/{company_id}/jobs")
def company_job_ids(company_id: str, db: DB):
    from .models import Job
    return [j for j in db.scalars(select(Job.id).where(Job.company_id == company_id)).all()]


class NotifyIn(BaseModel):
    job_id: Annotated[str, Field(max_length=64)]
    candidate: Annotated[str, Field(max_length=160)]
    round_name: Annotated[str, Field(max_length=60)]
    outcome: Annotated[str, Field(max_length=80)]
    score: Annotated[str, Field(max_length=40)]
    report_path: Annotated[str, Field(max_length=200)]


@router.post("/notify-result")
def notify_result(body: NotifyIn, db: DB, settings: Cfg):
    """Emails every HR user of the job's company when a candidate finishes an interview round."""
    from .hr_notify import notify_company_hr
    from .models import Job
    job = db.get(Job, body.job_id)
    title = job.title if job else "the role"
    n = notify_company_hr(
        db, settings, body.job_id,
        f"{body.candidate} finished {body.round_name} for {title}: {body.outcome}",
        f"{body.candidate} has finished {body.round_name} for the {title} role.",
        [("Candidate", body.candidate), ("Role", title), ("Round", body.round_name), ("Result", body.outcome), ("Score", body.score)],
        body.report_path, "Open interview report",
    )
    return {"sent": n}


# ---------------------------------------------------------------- forgot / reset password
# Stateless reset token: user id + expiry + a signature that also covers the CURRENT password hash,
# so it stops working after the password is changed (single use) and after 1 hour.

RESET_MINUTES = 60


def _sig(settings: Settings, user: HrUser, exp: int) -> str:
    key = settings.join_token_secret.get_secret_value().encode()
    msg = f"reset|{user.id}|{exp}|{user.password_hash}".encode()
    return base64.urlsafe_b64encode(hmac.new(key, msg, hashlib.sha256).digest()).decode().rstrip("=")


def make_reset_token(settings: Settings, user: HrUser) -> str:
    exp = int(time.time()) + RESET_MINUTES * 60
    return f"{user.id}.{exp}.{_sig(settings, user, exp)}"


def user_from_reset_token(db: Session, settings: Settings, token: str) -> HrUser | None:
    try:
        uid, exp_s, sig = token.split(".")
        exp = int(exp_s)
    except ValueError:
        return None
    user = db.get(HrUser, uid)
    if user is None or exp < time.time() or not hmac.compare_digest(sig, _sig(settings, user, exp)):
        return None
    return user


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: Annotated[str, Field(min_length=20, max_length=300)]
    password: Annotated[str, Field(min_length=8, max_length=128)]


@router.post("/forgot")
def forgot(body: ForgotIn, db: DB, settings: Cfg):
    """Emails a reset link when the account exists. Always answers the same, so emails can't be probed."""
    user = db.scalar(select(HrUser).where(HrUser.email == body.email.lower()))
    if user is not None:
        link = (settings.hr_app_url or settings.public_app_url).rstrip("/") + "/hr/reset?token=" + make_reset_token(settings, user)
        first = (user.name or "there").split()[0]
        subject = "Reset your AI Recruit HR password"
        intro = f"We got a request to reset your password. The link works for {RESET_MINUTES} minutes. If it wasn't you, ignore this email."
        mail = OutgoingEmail(
            to=user.email, to_name=user.name, subject=subject,
            text=_text([f"Hi {first},", "", intro, "", "Reset your password:", link]),
            html=_layout(settings, subject, _p(f"Hi {first},") + _p(intro), [], ("Reset password", link)),
        )
        try:
            send_email(settings, mail)
        except EmailError as e:
            log.warning("reset mail to %s failed: %s", user.email, e)
    return {"ok": True}


@router.post("/reset")
def reset(body: ResetIn, db: DB, settings: Cfg):
    user = user_from_reset_token(db, settings, body.token)
    if user is None:
        return _err("This reset link is invalid or has expired. Please request a new one.", "bad_token", 400)
    user.password_hash = hash_password(body.password)
    db.commit()
    return {"ok": True}

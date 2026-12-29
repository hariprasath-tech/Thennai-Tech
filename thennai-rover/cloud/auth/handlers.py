"""AWS Lambda handlers for Thennai Rover authentication."""

import json
import time
import uuid

from config import settings
import db
import emailer
import security


def _cors_headers() -> dict[str, str]:
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": settings.cors_allow_origin,
        "Access-Control-Allow-Headers": "Content-Type,Authorization",
        "Access-Control-Allow-Methods": "POST,OPTIONS",
    }


def _response(status_code: int, payload: dict) -> dict:
    return {
        "statusCode": status_code,
        "headers": _cors_headers(),
        "body": json.dumps(payload),
    }


def _parse_body(event: dict) -> dict:
    raw = event.get("body")
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def _get_client_ip(event: dict) -> str:
    request_context = event.get("requestContext") or {}
    http_info = request_context.get("http") or {}
    if http_info.get("sourceIp"):
        return str(http_info["sourceIp"])
    identity = request_context.get("identity") or {}
    if identity.get("sourceIp"):
        return str(identity["sourceIp"])
    headers = event.get("headers") or {}
    forwarded = headers.get("x-forwarded-for") or headers.get("X-Forwarded-For") or ""
    return forwarded.split(",")[0].strip() or "unknown"


def register_handler(event: dict, _context) -> dict:
    body = _parse_body(event)
    name = str(body.get("name") or "").strip()
    email = security.normalize_email(body.get("email") or "")
    password = str(body.get("password") or "")

    if not name:
        return _response(400, {"error": "Please enter your name."})
    if not security.is_valid_email(email):
        return _response(400, {"error": "Please enter a valid email address."})

    password_err = security.validate_password_strength(password)
    if password_err:
        return _response(400, {"error": password_err})

    user_id = str(uuid.uuid4())
    password_hash = security.hash_password(password)
    created = db.create_user(user_id=user_id, name=name, email=email, password_hash=password_hash)
    if not created:
        return _response(409, {"error": "An account with this email already exists."})

    emailer.send_welcome_email(to_email=email, name=name)

    return _response(
        201,
        {
            "message": f"Welcome to Thennai Rover, {name}",
            "user": {"user_id": user_id, "name": name, "email": email},
        },
    )


def login_handler(event: dict, _context) -> dict:
    body = _parse_body(event)
    email = security.normalize_email(body.get("email") or "")
    password = str(body.get("password") or "")

    if not security.is_valid_email(email) or not password:
        return _response(400, {"error": "Please enter a valid email and password."})

    user = db.get_user_by_email(email)
    if not user or not security.verify_password(password, user.get("password_hash", "")):
        return _response(401, {"error": "Invalid email or password."})

    token = security.issue_jwt(
        user_id=user["user_id"],
        email=user["email"],
        name=user["name"],
        secret_key=settings.jwt_secret,
        expiry_hours=settings.jwt_expiry_hours,
    )

    return _response(
        200,
        {
            "token": token,
            "user": {
                "user_id": user["user_id"],
                "name": user["name"],
                "email": user["email"],
            },
        },
    )


def forgot_password_handler(event: dict, _context) -> dict:
    body = _parse_body(event)
    email = security.normalize_email(body.get("email") or "")
    if not security.is_valid_email(email):
        return _response(400, {"error": "Please enter a valid email address."})

    client_ip = _get_client_ip(event)
    ip_allowed, ip_retry = db.check_and_increment_rate_limit(
        key=f"IP#{client_ip}",
        max_requests=settings.otp_rate_limit_max_per_ip,
        window_seconds=settings.otp_rate_limit_window_seconds,
    )
    if not ip_allowed:
        return _response(
            429,
            {"error": f"Too many OTP requests. Please try again in {ip_retry} seconds."},
        )

    # Check email-keyed rate limit regardless of whether the email exists so
    # responses never leak account existence.
    email_allowed, email_retry = db.check_and_increment_rate_limit(
        key=f"EMAIL#{email}",
        max_requests=settings.otp_rate_limit_max_per_email,
        window_seconds=settings.otp_rate_limit_window_seconds,
        cooldown_seconds=settings.otp_resend_cooldown_seconds,
    )
    if not email_allowed:
        return _response(
            429,
            {"error": f"Please wait {email_retry} seconds before requesting another code."},
        )

    generic_ok = {
        "message": "If an account exists for this email, a 6-digit OTP has been sent."
    }

    now = int(time.time())
    existing_otp = db.get_otp_record(email)
    if existing_otp and int(existing_otp.get("locked_until", 0)) > now:
        # Still return generic response so account existence/state isn't leaked here
        return _response(200, generic_ok)

    user = db.get_user_by_email(email)
    if user:
        otp = security.generate_otp()
        otp_hash = security.hash_secret_value("otp", email, otp, settings.otp_secret)
        expires_at = now + settings.otp_expiry_minutes * 60
        db.save_otp_record(email=email, otp_hash=otp_hash, expires_at=expires_at)
        emailer.send_otp_email(
            to_email=email,
            otp=otp,
            expiry_minutes=settings.otp_expiry_minutes,
        )

    return _response(200, generic_ok)


def verify_otp_handler(event: dict, _context) -> dict:
    body = _parse_body(event)
    email = security.normalize_email(body.get("email") or "")
    otp = str(body.get("otp") or "").strip()

    if not security.is_valid_email(email) or len(otp) != 6 or not otp.isdigit():
        return _response(400, {"error": "Please enter a valid email and 6-digit code."})

    record = db.get_otp_record(email)
    if not record:
        return _response(400, {"error": "Invalid or expired OTP code."})

    now = int(time.time())
    locked_until = int(record.get("locked_until", 0))
    if locked_until > now:
        wait_mins = max(1, (locked_until - now + 59) // 60)
        return _response(
            429,
            {"error": f"Too many wrong attempts. Try again in {wait_mins} minute(s)."},
        )

    if record.get("used"):
        return _response(400, {"error": "This OTP code has already been used."})

    if int(record.get("expires_at", 0)) < now:
        return _response(400, {"error": "This OTP code has expired. Please request a new one."})

    is_match = security.verify_secret_hash(
        namespace="otp",
        email=email,
        candidate_value=otp,
        stored_hash=record.get("otp_hash", ""),
        secret_key=settings.otp_secret,
    )
    if not is_match:
        attempts, new_locked_until = db.record_failed_otp_attempt(
            email=email,
            max_attempts=settings.otp_max_attempts,
            lock_seconds=settings.otp_lock_minutes * 60,
        )
        if new_locked_until > now:
            return _response(
                429,
                {
                    "error": (
                        f"Too many wrong attempts. Locked for {settings.otp_lock_minutes} minutes."
                    )
                },
            )
        remaining = max(0, settings.otp_max_attempts - attempts)
        return _response(
            400,
            {"error": f"Incorrect OTP code. {remaining} attempt(s) left."},
        )

    reset_token = security.generate_reset_token()
    reset_token_hash = security.hash_secret_value(
        "reset", email, reset_token, settings.otp_secret
    )
    marked = db.mark_otp_verified(email=email, reset_token_hash=reset_token_hash)
    if not marked:
        return _response(400, {"error": "OTP expired or already used. Please request a new one."})

    return _response(
        200,
        {
            "verified": True,
            "reset_token": reset_token,
            "message": "OTP verified.",
        },
    )


def reset_password_handler(event: dict, _context) -> dict:
    body = _parse_body(event)
    email = security.normalize_email(body.get("email") or "")
    reset_token = str(body.get("reset_token") or "").strip()
    new_password = str(body.get("new_password") or "")

    if not security.is_valid_email(email) or not reset_token:
        return _response(400, {"error": "Invalid password reset request."})

    password_err = security.validate_password_strength(new_password)
    if password_err:
        return _response(400, {"error": password_err})

    reset_token_hash = security.hash_secret_value(
        "reset", email, reset_token, settings.otp_secret
    )
    consumed = db.consume_verified_otp(email=email, reset_token_hash=reset_token_hash)
    if not consumed:
        return _response(
            400,
            {"error": "Reset session expired or already used. Please request a new OTP."},
        )

    new_hash = security.hash_password(new_password)
    db.update_user_password(email=email, password_hash=new_hash)
    emailer.send_password_changed_email(to_email=email)

    return _response(200, {"message": "Your password was changed."})


def lambda_handler(event: dict, context) -> dict:
    """Unified router for HTTP API / REST API Gateway integration."""
    request_context = event.get("requestContext") or {}
    http_info = request_context.get("http") or {}
    method = (http_info.get("method") or event.get("httpMethod") or "").upper()
    path = (event.get("rawPath") or event.get("path") or "").rstrip("/")

    if method == "OPTIONS":
        return _response(204, {})

    if path.endswith("/auth/register") and method == "POST":
        return register_handler(event, context)
    if path.endswith("/auth/login") and method == "POST":
        return login_handler(event, context)
    if path.endswith("/auth/forgot-password") and method == "POST":
        return forgot_password_handler(event, context)
    if path.endswith("/auth/verify-otp") and method == "POST":
        return verify_otp_handler(event, context)
    if path.endswith("/auth/reset-password") and method == "POST":
        return reset_password_handler(event, context)

    return _response(404, {"error": "Route not found."})

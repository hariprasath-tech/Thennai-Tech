"""Password hashing, OTP hashing, validation, and JWT utilities."""

import hashlib
import hmac
import re
import secrets
import time
import bcrypt
import jwt

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
LETTER_REGEX = re.compile(r"[A-Za-z]")
NUMBER_REGEX = re.compile(r"\d")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def is_valid_email(email: str) -> bool:
    return bool(EMAIL_REGEX.match(normalize_email(email)))


def validate_password_strength(password: str) -> str | None:
    if not password or len(password) < 8:
        return "Password must be at least 8 characters long."
    if not LETTER_REGEX.search(password) or not NUMBER_REGEX.search(password):
        return "Password must include at least one letter and one number."
    return None


def hash_password(password: str) -> str:
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12))
    return hashed.decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    if not password or not password_hash:
        return False
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def generate_reset_token() -> str:
    return secrets.token_urlsafe(32)


def hash_secret_value(namespace: str, email: str, value: str, secret_key: str) -> str:
    """Compute an HMAC-SHA256 digest so raw OTPs and reset tokens are never stored."""
    message = f"{namespace}:{normalize_email(email)}:{value}".encode("utf-8")
    return hmac.new(secret_key.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_secret_hash(
    namespace: str,
    email: str,
    candidate_value: str,
    stored_hash: str,
    secret_key: str,
) -> bool:
    if not candidate_value or not stored_hash:
        return False
    expected = hash_secret_value(namespace, email, candidate_value, secret_key)
    return hmac.compare_digest(expected, stored_hash)


def issue_jwt(user_id: str, email: str, name: str, secret_key: str, expiry_hours: int) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "email": normalize_email(email),
        "name": name,
        "iat": now,
        "exp": now + expiry_hours * 3600,
    }
    return jwt.encode(payload, secret_key, algorithm="HS256")

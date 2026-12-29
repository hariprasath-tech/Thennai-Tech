"""DynamoDB persistence for users, OTPs, and rate limiting."""

import time
import boto3
from botocore.exceptions import ClientError

from config import settings

_dynamodb = None


def _get_dynamodb():
    global _dynamodb
    if _dynamodb is None:
        _dynamodb = boto3.resource("dynamodb", region_name=settings.aws_region)
    return _dynamodb


def _users_table():
    return _get_dynamodb().Table(settings.users_table)


def _otps_table():
    return _get_dynamodb().Table(settings.otps_table)


def get_user_by_email(email: str) -> dict | None:
    response = _users_table().get_item(Key={"email": email})
    return response.get("Item")


def create_user(user_id: str, name: str, email: str, password_hash: str) -> bool:
    now = int(time.time())
    try:
        _users_table().put_item(
            Item={
                "email": email,
                "user_id": user_id,
                "name": name,
                "password_hash": password_hash,
                "created_at": now,
                "updated_at": now,
            },
            ConditionExpression="attribute_not_exists(email)",
        )
        return True
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def update_user_password(email: str, password_hash: str) -> None:
    now = int(time.time())
    _users_table().update_item(
        Key={"email": email},
        UpdateExpression="SET password_hash = :ph, updated_at = :now",
        ConditionExpression="attribute_exists(email)",
        ExpressionAttributeValues={
            ":ph": password_hash,
            ":now": now,
        },
    )


def get_otp_record(email: str) -> dict | None:
    response = _otps_table().get_item(Key={"pk": f"OTP#{email}"})
    return response.get("Item")


def save_otp_record(email: str, otp_hash: str, expires_at: int, locked_until: int = 0) -> None:
    now = int(time.time())
    ttl = max(expires_at, locked_until, now) + 3600
    _otps_table().put_item(
        Item={
            "pk": f"OTP#{email}",
            "email": email,
            "otp_hash": otp_hash,
            "reset_token_hash": "",
            "expires_at": expires_at,
            "attempts": 0,
            "locked_until": locked_until,
            "verified": False,
            "used": False,
            "created_at": now,
            "ttl": ttl,
        }
    )


def record_failed_otp_attempt(email: str, max_attempts: int, lock_seconds: int) -> tuple[int, int]:
    """Increment wrong OTP attempts; lock for lock_seconds once max_attempts is reached."""
    now = int(time.time())
    existing = get_otp_record(email) or {}
    attempts = int(existing.get("attempts", 0)) + 1
    locked_until = now + lock_seconds if attempts >= max_attempts else int(existing.get("locked_until", 0))
    ttl = max(int(existing.get("ttl", now)), locked_until + 3600)

    _otps_table().update_item(
        Key={"pk": f"OTP#{email}"},
        UpdateExpression="SET attempts = :attempts, locked_until = :locked, #ttl = :ttl",
        ExpressionAttributeNames={"#ttl": "ttl"},
        ExpressionAttributeValues={
            ":attempts": attempts,
            ":locked": locked_until,
            ":ttl": ttl,
        },
    )
    return attempts, locked_until


def mark_otp_verified(email: str, reset_token_hash: str) -> bool:
    now = int(time.time())
    try:
        _otps_table().update_item(
            Key={"pk": f"OTP#{email}"},
            UpdateExpression="SET verified = :true, reset_token_hash = :rth, verified_at = :now",
            ConditionExpression="attribute_exists(pk) AND used = :false AND expires_at >= :now",
            ExpressionAttributeValues={
                ":true": True,
                ":false": False,
                ":rth": reset_token_hash,
                ":now": now,
            },
        )
        return True
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def consume_verified_otp(email: str, reset_token_hash: str) -> bool:
    """Atomically mark a verified OTP reset flow as single-use consumed."""
    now = int(time.time())
    try:
        _otps_table().update_item(
            Key={"pk": f"OTP#{email}"},
            UpdateExpression="SET used = :true, used_at = :now",
            ConditionExpression=(
                "attribute_exists(pk) AND verified = :true AND used = :false "
                "AND expires_at >= :now AND reset_token_hash = :rth"
            ),
            ExpressionAttributeValues={
                ":true": True,
                ":false": False,
                ":now": now,
                ":rth": reset_token_hash,
            },
        )
        return True
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def check_and_increment_rate_limit(
    key: str,
    max_requests: int,
    window_seconds: int,
    cooldown_seconds: int = 0,
) -> tuple[bool, int]:
    """Check sliding-window + cooldown rate limit in DynamoDB.

    Returns (allowed, retry_after_seconds).
    """
    now = int(time.time())
    pk = f"RL#{key}"
    resp = _otps_table().get_item(Key={"pk": pk})
    item = resp.get("Item")

    if item:
        window_start = int(item.get("window_start", now))
        count = int(item.get("count", 0))
        last_sent_at = int(item.get("last_sent_at", 0))

        if cooldown_seconds > 0 and now - last_sent_at < cooldown_seconds:
            return False, cooldown_seconds - (now - last_sent_at)

        if now - window_start < window_seconds:
            if count >= max_requests:
                return False, window_seconds - (now - window_start)
            new_count = count + 1
            new_window_start = window_start
        else:
            new_count = 1
            new_window_start = now
    else:
        new_count = 1
        new_window_start = now

    _otps_table().put_item(
        Item={
            "pk": pk,
            "window_start": new_window_start,
            "count": new_count,
            "last_sent_at": now,
            "ttl": new_window_start + window_seconds + 300,
        }
    )
    return True, 0

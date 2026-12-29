"""Environment-backed configuration for Thennai Rover auth Lambdas."""

import os


def _get_env(name: str, default: str | None = None, required: bool = False) -> str:
    value = os.environ.get(name, default)
    if required and (value is None or str(value).strip() == ""):
        raise RuntimeError(f"Missing required environment variable: {name}")
    return str(value).strip() if value is not None else ""


def _get_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


class Settings:
    """Lazy settings reader so tests/imports don't crash without runtime secrets."""

    @property
    def aws_region(self) -> str:
        return _get_env("AWS_REGION", "ap-south-1")

    @property
    def users_table(self) -> str:
        return _get_env("USERS_TABLE", required=True)

    @property
    def otps_table(self) -> str:
        return _get_env("OTPS_TABLE", required=True)

    @property
    def ses_from_email(self) -> str:
        return _get_env("SES_FROM_EMAIL", required=True)

    @property
    def jwt_secret(self) -> str:
        return _get_env("JWT_SECRET", required=True)

    @property
    def otp_secret(self) -> str:
        return _get_env("OTP_SECRET", required=True)

    @property
    def jwt_expiry_hours(self) -> int:
        return _get_int("JWT_EXPIRY_HOURS", 24 * 30)

    @property
    def otp_expiry_minutes(self) -> int:
        return _get_int("OTP_EXPIRY_MINUTES", 10)

    @property
    def otp_max_attempts(self) -> int:
        return _get_int("OTP_MAX_ATTEMPTS", 5)

    @property
    def otp_lock_minutes(self) -> int:
        return _get_int("OTP_LOCK_MINUTES", 15)

    @property
    def otp_resend_cooldown_seconds(self) -> int:
        return _get_int("OTP_RESEND_COOLDOWN_SECONDS", 30)

    @property
    def otp_rate_limit_max_per_email(self) -> int:
        return _get_int("OTP_RATE_LIMIT_MAX_PER_EMAIL", 5)

    @property
    def otp_rate_limit_max_per_ip(self) -> int:
        return _get_int("OTP_RATE_LIMIT_MAX_PER_IP", 15)

    @property
    def otp_rate_limit_window_seconds(self) -> int:
        return _get_int("OTP_RATE_LIMIT_WINDOW_SECONDS", 900)

    @property
    def cors_allow_origin(self) -> str:
        return _get_env("CORS_ALLOW_ORIGIN", "*")


settings = Settings()

"""Amazon SES email notifications for Thennai Rover auth."""

import boto3

from config import settings

_ses = None


def _get_ses():
    global _ses
    if _ses is None:
        _ses = boto3.client("ses", region_name=settings.aws_region)
    return _ses


def _send_email(to_email: str, subject: str, body_text: str) -> None:
    _get_ses().send_email(
        Source=settings.ses_from_email,
        Destination={"ToAddresses": [to_email]},
        Message={
            "Subject": {"Data": subject, "Charset": "UTF-8"},
            "Body": {
                "Text": {"Data": body_text, "Charset": "UTF-8"},
            },
        },
    )


def send_welcome_email(to_email: str, name: str) -> None:
    subject = f"Welcome to Thennai Rover, {name}"
    body = (
        f"Welcome to Thennai Rover, {name}.\n\n"
        "Your farmer account is now ready. Sign in once with internet so you can "
        "open the app offline in your coconut farm.\n\n"
        "- Thennai Tech"
    )
    _send_email(to_email, subject, body)


def send_otp_email(to_email: str, otp: str, expiry_minutes: int) -> None:
    subject = "Your Thennai Rover password reset code"
    body = (
        f"Your 6-digit password reset code is: {otp}\n\n"
        f"This code expires in {expiry_minutes} minutes and can only be used once.\n"
        "If you did not request a password reset, you can ignore this email.\n\n"
        "- Thennai Tech"
    )
    _send_email(to_email, subject, body)


def send_password_changed_email(to_email: str) -> None:
    subject = "Your password was changed"
    body = (
        "Your password was changed for your Thennai Rover account.\n\n"
        "If you made this change, no further action is needed. "
        "If you did not make this change, please reset your password immediately.\n\n"
        "- Thennai Tech"
    )
    _send_email(to_email, subject, body)

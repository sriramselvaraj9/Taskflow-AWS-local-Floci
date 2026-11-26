"""Modern, responsive email service for TaskFlow member invitations and notifications."""

import html
import logging
from datetime import datetime
from pathlib import Path
from typing import Optional, Tuple

import httpx

# pyrefly: ignore[missing-import]
from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import settings

logger = logging.getLogger("taskflow.email")

# Configure Jinja2 Template Environment for responsive HTML emails
TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
jinja_env = Environment(
    loader=FileSystemLoader(TEMPLATES_DIR),
    autoescape=select_autoescape(["html", "xml"]),
)


def _get_brevo_api_config() -> Optional[Tuple[str, str, str]]:
    """Resolves Brevo REST API v3 key and sender information."""
    api_key = getattr(settings, "BREVO_API_KEY", None)
    if not api_key or "your_" in api_key.lower():
        return None
    api_key = api_key.strip().strip('"\'')
    while api_key.startswith("xkeysib-xkeysib-"):
        api_key = "xkeysib-" + api_key[len("xkeysib-xkeysib-") :]
    if not (api_key.startswith("xkeysib-") or len(api_key) > 20):
        return None

    raw_sender = (
        getattr(settings, "BREVO_FROM", None)
        or getattr(settings, "BREVO_USER", None)
        or "noreply@taskflow.local"
    )
    sender_name = "TaskFlow Admin"
    sender_email = "noreply@taskflow.local"

    if "<" in raw_sender and ">" in raw_sender:
        parts = raw_sender.split("<")
        sender_name = parts[0].strip(' "\'') or "TaskFlow Admin"
        sender_email = parts[1].split(">")[0].strip(' "\'')
    elif "@" in raw_sender:
        sender_email = raw_sender.strip(' "\'')

    return api_key, sender_email, sender_name


async def _send_brevo_api_async(
    to_email: str,
    to_name: str,
    invite_url: str,
    inviter_name: str,
    api_key: str,
    sender_email: str,
    sender_name: str,
    designation: Optional[str] = None,
) -> bool:
    """Dispatches invitation email via Brevo REST API v3 over HTTPS (Port 443)."""
    try:
        url = "https://api.brevo.com/v3/smtp/email"
        headers = {
            "accept": "application/json",
            "api-key": api_key,
            "content-type": "application/json",
        }
        role_text = f" as {designation.strip()}" if designation and designation.strip() else ""
        text_content = (
            f"Hi {to_name},\n\n"
            f"You have been invited to join TaskFlow by {inviter_name}{role_text}.\n\n"
            f"Please open this link to accept the invitation and set your password:\n{invite_url}\n\n"
            f"This link is valid for 7 days.\n\n"
            f"- The TaskFlow Team"
        )
        html_content = build_invite_html(to_name, invite_url, inviter_name, designation)
        payload = {
            "sender": {"name": sender_name, "email": sender_email},
            "to": [{"email": to_email, "name": to_name or to_email.split("@")[0]}],
            "subject": "You're invited to join TaskFlow - Set up your account",
            "htmlContent": html_content,
            "textContent": text_content,
        }

        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code in (200, 201, 202):
                logger.info(
                    "Invite email sent successfully to %s via Brevo REST API v3 (status %d)",
                    to_email,
                    resp.status_code,
                )
                return True
            else:
                logger.warning(
                    "Brevo REST API error for %s (status %d): %s",
                    to_email,
                    resp.status_code,
                    resp.text,
                )
                return False
    except Exception as e:
        logger.warning("Brevo REST API request to %s failed: %s", to_email, str(e))
        return False


async def send_invite_email(
    to_email: str,
    to_name: str,
    invite_url: str,
    inviter_name: str = "Admin",
    designation: Optional[str] = None,
) -> bool:
    """
    Asynchronously sends member invitation email via Brevo REST API v3 (HTTPS 443).
    Never blocks or crashes request execution.
    """
    brevo_cfg = _get_brevo_api_config()
    if brevo_cfg:
        api_key, sender_email, sender_name = brevo_cfg
        logger.info("Attempting invitation delivery to %s via Brevo REST API v3...", to_email)
        success = await _send_brevo_api_async(
            to_email=to_email,
            to_name=to_name,
            invite_url=invite_url,
            inviter_name=inviter_name,
            api_key=api_key,
            sender_email=sender_email,
            sender_name=sender_name,
            designation=designation,
        )
        if success:
            return True

    logger.info("[DEV INVITE LINK] For %s: %s", to_email, invite_url)
    return False


def build_invite_html(
    name: str,
    invite_url: str,
    inviter_name: str = "Admin",
    designation: Optional[str] = None,
) -> str:
    """Generates modern responsive HTML invitation email using Jinja2 templates."""
    clean_desig = designation.strip() if designation and designation.strip() else None
    try:
        template = jinja_env.get_template("emails/member_invite.html")
        return template.render(
            name=name,
            invite_url=invite_url,
            inviter_name=inviter_name,
            designation=clean_desig,
            current_year=datetime.now().year,
        )
    except Exception as exc:
        logger.warning(
            "Jinja2 template render failed for member_invite.html (%s); falling back to default HTML",
            exc,
        )
        return _fallback_invite_html(name, invite_url, inviter_name, clean_desig)


def build_task_assigned_html(
    assignee_name: str,
    task_title: str,
    project_name: str,
    task_url: str,
    priority: str = "MEDIUM",
    due_date: Optional[str] = None,
    description: Optional[str] = None,
) -> str:
    """Generates modern responsive HTML task assignment notification using Jinja2 templates."""
    template = jinja_env.get_template("emails/task_assigned.html")
    return template.render(
        assignee_name=assignee_name,
        task_title=task_title,
        project_name=project_name,
        task_url=task_url,
        priority=priority,
        due_date=due_date,
        description=description,
        current_year=datetime.now().year,
    )


def _fallback_invite_html(
    name: str,
    invite_url: str,
    inviter_name: str = "Admin",
    designation: Optional[str] = None,
) -> str:
    """Minimal inline HTML fallback if template loader encounters file issues."""
    safe_name = html.escape(name or "")
    safe_inviter = html.escape(inviter_name or "Admin")
    safe_url = html.escape(invite_url or "", quote=True)
    safe_designation = html.escape(designation) if designation else ""
    role_info = f" as <strong>{safe_designation}</strong>" if safe_designation else ""
    return f"""<!DOCTYPE html>
<html>
<body style="font-family: sans-serif; background-color: #f1f5f9; padding: 40px 20px;">
  <div style="max-width: 500px; margin: 0 auto; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #e2e8f0;">
    <h2 style="color: #4f46e5; margin-top: 0;">TaskFlow Invitation</h2>
    <p>Hi {safe_name},</p>
    <p><strong>{safe_inviter}</strong> invited you to join TaskFlow{role_info}.</p>
    <p><a href="{safe_url}" style="display: inline-block; background: #4f46e5; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none;">Set Password & Accept</a></p>
    <p style="font-size: 12px; color: #64748b; margin-top: 24px;">Link: {safe_url}</p>
  </div>
</body>
</html>"""



def build_password_reset_html(name: str, reset_url: str) -> str:
    """Generates modern responsive HTML password reset email using Jinja2 templates."""
    try:
        template = jinja_env.get_template("emails/password_reset.html")
        return template.render(
            name=name,
            reset_url=reset_url,
            current_year=datetime.now().year,
        )
    except Exception as exc:
        logger.warning(
            "Jinja2 template render failed for password_reset.html (%s); falling back to default HTML",
            exc,
        )
        return _fallback_reset_html(name, reset_url)


def _fallback_reset_html(name: str, reset_url: str) -> str:
    """Minimal inline HTML fallback if password reset template file is unreadable."""
    safe_name = html.escape(name or "")
    safe_url = html.escape(reset_url or "", quote=True)
    return f"""<!DOCTYPE html>
<html>
<body style="font-family: sans-serif; background-color: #f1f5f9; padding: 40px 20px;">
  <div style="max-width: 500px; margin: 0 auto; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #e2e8f0;">
    <h2 style="color: #4f46e5; margin-top: 0;">TaskFlow Password Reset</h2>
    <p>Hi {safe_name},</p>
    <p>We received a request to reset your password. Click the link below within 15 minutes to choose a new password:</p>
    <p><a href="{safe_url}" style="display: inline-block; background: #4f46e5; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none;">Reset Password</a></p>
    <p style="font-size: 12px; color: #64748b; margin-top: 24px;">Link: {safe_url}</p>
  </div>
</body>
</html>"""


async def send_password_reset_email(
    to_email: str,
    to_name: str,
    reset_url: str,
) -> bool:
    """Asynchronously sends password reset email via Brevo REST API v3 (HTTPS 443)."""
    subject = "Reset your TaskFlow password"
    html_content = build_password_reset_html(to_name, reset_url)
    text_content = (
        f"Hi {to_name},\n\n"
        f"We received a request to reset your TaskFlow password.\n\n"
        f"Please open this link to reset your password (valid for 15 minutes):\n{reset_url}\n\n"
        f"If you did not request a password reset, you can safely ignore this email.\n\n"
        f"- The TaskFlow Team"
    )

    brevo_cfg = _get_brevo_api_config()
    if brevo_cfg:
        api_key, sender_email, sender_name = brevo_cfg
        try:
            url = "https://api.brevo.com/v3/smtp/email"
            headers = {
                "accept": "application/json",
                "api-key": api_key,
                "content-type": "application/json",
            }
            payload = {
                "sender": {"name": sender_name, "email": sender_email},
                "to": [{"email": to_email, "name": to_name or to_email.split("@")[0]}],
                "subject": subject,
                "htmlContent": html_content,
                "textContent": text_content,
            }
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code in (200, 201, 202):
                    logger.info("Password reset email sent successfully to %s via Brevo REST API v3", to_email)
                    return True
        except Exception as exc:
            logger.warning("Brevo REST API password reset email failed for %s: %s", to_email, exc)

    logger.info("[DEV RESET LINK] For %s: %s", to_email, reset_url)
    return False


class EmailService:
    """Wrapper class for dependency injection."""

    @staticmethod
    async def send_invite_email(
        to_email: str,
        to_name: str,
        invite_url: str,
        inviter_name: str = "Admin",
        designation: Optional[str] = None,
    ) -> bool:
        return await send_invite_email(to_email, to_name, invite_url, inviter_name, designation)

    @staticmethod
    async def send_password_reset_email(
        to_email: str,
        to_name: str,
        reset_url: str,
    ) -> bool:
        return await send_password_reset_email(to_email, to_name, reset_url)


email_service = EmailService()

__all__ = [
    "build_invite_html",
    "build_task_assigned_html",
    "build_password_reset_html",
    "send_invite_email",
    "send_password_reset_email",
    "EmailService",
    "email_service",
]


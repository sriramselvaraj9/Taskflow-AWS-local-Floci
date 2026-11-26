"""Tests for backend email service: HTML generation, Brevo REST API error handling, and async dispatch."""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.email_service import build_invite_html, send_invite_email, email_service


def test_build_invite_html():
    """Verify HTML generation contains recipient name, link, designation, and TaskFlow branding."""
    html = build_invite_html(
        name="Alice",
        invite_url="http://localhost:3000/auth/set-password?token=123",
        inviter_name="Bob",
        designation="Software Engineer",
    )
    assert "Alice" in html
    assert "Bob" in html
    assert "Software Engineer" in html
    assert "http://localhost:3000/auth/set-password?token=123" in html
    assert "TaskFlow" in html


@pytest.mark.asyncio
async def test_send_invite_email_handles_api_failure():
    """Ensure Brevo API errors do not raise uncaught exceptions and return False gracefully."""
    with patch("app.services.email_service._get_brevo_api_config", return_value=("xkeysib-test-key-1234567890", "noreply@example.com", "TaskFlow")), \
         patch("httpx.AsyncClient.post", side_effect=Exception("API connection refused")):
        success = await send_invite_email(
            to_email="test@example.com",
            to_name="Test User",
            invite_url="http://localhost:3000/auth/set-password?token=abc",
            inviter_name="Admin",
        )
        assert success is False


@pytest.mark.asyncio
async def test_send_invite_email_success():
    """Verify successful Brevo REST API v3 dispatch flow."""
    mock_resp = MagicMock()
    mock_resp.status_code = 201
    with patch("app.services.email_service._get_brevo_api_config", return_value=("xkeysib-test-key-1234567890", "noreply@example.com", "TaskFlow")), \
         patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=mock_resp) as mock_post:
        success = await email_service.send_invite_email(
            to_email="test@example.com",
            to_name="Test User",
            invite_url="http://localhost:3000/auth/set-password?token=abc",
            inviter_name="Admin",
            designation="Full Stack Dev",
        )
        assert success is True
        assert mock_post.called

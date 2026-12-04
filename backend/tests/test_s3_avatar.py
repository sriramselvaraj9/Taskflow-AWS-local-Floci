"""Unit and integration tests for Phase 2: S3 Avatar Storage."""

import os
from unittest.mock import MagicMock
import pytest
from app.core.exceptions import ValidationException
from app.services.s3_service import S3Service


def test_s3_service_validation_rules():
    """Verify MIME type and 2MB file size enforcement."""
    service = S3Service()
    test_user_id = "usr_test_123"

    # 1. Valid PNG / WebP / JPEG
    for valid_type in ["image/png", "image/jpeg", "image/webp"]:
        result = service.generate_avatar_upload_url(
            user_id=test_user_id,
            file_type=valid_type,
            file_size=500 * 1024,  # 500 KB
        )
        assert "upload_url" in result
        assert "object_key" in result
        assert result["object_key"].startswith(f"avatars/{test_user_id}/")
        assert result["object_key"].endswith(".webp")
        assert result["expires_in_seconds"] == 300

    # 2. Unsupported MIME type rejected
    with pytest.raises(ValidationException) as exc_info:
        service.generate_avatar_upload_url(
            user_id=test_user_id,
            file_type="application/pdf",
            file_size=1024,
        )
    assert "Unsupported image type" in str(exc_info.value)

    # 3. Exceeding 2MB rejected
    with pytest.raises(ValidationException) as exc_info:
        service.generate_avatar_upload_url(
            user_id=test_user_id,
            file_type="image/png",
            file_size=3 * 1024 * 1024,  # 3 MB
        )
    assert "exceeds maximum allowed limit" in str(exc_info.value)

    # 4. Zero or negative file size rejected
    with pytest.raises(ValidationException) as exc_info:
        service.generate_avatar_upload_url(
            user_id=test_user_id,
            file_type="image/png",
            file_size=0,
        )
    assert "greater than 0" in str(exc_info.value)


def test_s3_avatar_ownership_isolation():
    """Verify that users can only confirm avatars in their own isolated namespace."""
    service = S3Service()
    user_a = "usr_alice"
    user_b = "usr_bob"

    alice_key = f"http://localhost:4566/taskflow-media/avatars/{user_a}/photo.webp"
    bob_key = f"http://localhost:4566/taskflow-media/avatars/{user_b}/photo.webp"

    # Alice owns her key
    assert service.validate_avatar_ownership(user_a, alice_key) is True
    # Alice CANNOT claim Bob's key
    assert service.validate_avatar_ownership(user_a, bob_key) is False


def test_s3_delete_old_avatar_by_url():
    """Verify old avatar URLs resolve to the user-scoped key and invoke S3 delete_object."""
    service = S3Service()
    mock_client = MagicMock()
    service._client = mock_client
    service.bucket_name = "taskflow-media"

    user_id = "usr_alice"
    old_url = f"http://localhost:4566/taskflow-media/avatars/{user_id}/old123.webp"

    assert service.delete_avatar_by_url(user_id, old_url) is True
    mock_client.delete_object.assert_called_once_with(
        Bucket="taskflow-media",
        Key=f"avatars/{user_id}/old123.webp",
    )

    # Another user's avatar URL must not be deleted
    mock_client.reset_mock()
    assert service.delete_avatar_by_url(user_id, "http://localhost:4566/taskflow-media/avatars/usr_bob/other.webp") is False
    mock_client.delete_object.assert_not_called()

    # S3 errors are caught and return False without raising
    mock_client.delete_object.side_effect = RuntimeError("S3 unavailable")
    assert service.delete_avatar_by_url(user_id, old_url) is False

"""Amazon S3 / Floci Object Storage Service for user avatars and media.

Provides pre-signed PUT upload URL generation with configurable expiry, strict MIME
and size validation, and user-isolated object namespaces.
"""

import logging
from typing import Any, Dict, Optional
from urllib.parse import urlparse
import uuid
from botocore.config import Config

from app.core.config import settings
from app.core.exceptions import ValidationException
from app.services.base_aws import BaseAWSService

logger = logging.getLogger("taskflow.s3")


class S3Service(BaseAWSService):
    """Manages S3 object storage operations and pre-signed URL generation."""

    def __init__(self) -> None:
        super().__init__()
        self.bucket_name = settings.S3_AVATAR_BUCKET
        self.public_endpoint_url = settings.effective_s3_public_endpoint_url
        self.avatar_prefix = settings.S3_AVATAR_PREFIX
        self._client: Any = None
        self._presign_client: Any = None

    @property
    def allowed_avatar_types(self) -> set[str]:
        return {t.strip().lower() for t in settings.ALLOWED_AVATAR_TYPES.split(",") if t.strip()}

    @property
    def client(self) -> Any:
        """Lazily creates and returns the Boto3 S3 client for backend operations."""
        if self._client is None:
            s3_config = Config(signature_version="s3v4", s3={"addressing_style": "path"})
            self._client = self.create_boto3_client("s3", config=s3_config)
        return self._client

    @property
    def presign_client(self) -> Any:
        """Client configured for client/browser-accessible presigned URL generation."""
        if self._presign_client is None:
            s3_config = Config(signature_version="s3v4", s3={"addressing_style": "path"})
            presign_endpoint = self.public_endpoint_url or self.endpoint_url
            self._presign_client = self.create_boto3_client("s3", endpoint_url=presign_endpoint, config=s3_config)
        return self._presign_client

    def generate_avatar_upload_url(
        self,
        user_id: str,
        file_type: str,
        file_size: int,
    ) -> Dict[str, Any]:
        """Validates file constraints and generates a pre-signed PUT upload URL.

        Restricts upload path strictly to avatars/{user_id}/{unique_id}.webp
        Expires according to settings.PRESIGNED_EXPIRATION_SECONDS.
        """
        clean_type = file_type.strip().lower()
        if clean_type not in self.allowed_avatar_types:
            raise ValidationException(
                f"Unsupported image type '{file_type}'. Supported formats: WebP, PNG, JPEG."
            )

        if file_size <= 0:
            raise ValidationException("File size must be greater than 0 bytes.")

        max_size = settings.MAX_AVATAR_SIZE_BYTES
        if file_size > max_size:
            max_mb = max_size // (1024 * 1024)
            raise ValidationException(f"File size exceeds maximum allowed limit of {max_mb} MB.")

        if not self.bucket_name:
            raise ValidationException("S3_AVATAR_BUCKET must be configured in environment or settings.")

        # User-specific isolated object key
        file_uuid = uuid.uuid4().hex
        object_key = f"{self.avatar_prefix}/{user_id}/{file_uuid}.webp"
        expiration = settings.PRESIGNED_EXPIRATION_SECONDS

        try:
            # Generate pre-signed PUT URL using presign_client
            presigned_url = self.presign_client.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": self.bucket_name,
                    "Key": object_key,
                    "ContentType": clean_type,
                },
                ExpiresIn=expiration,
            )
        except Exception as exc:
            logger.error(f"Failed to generate pre-signed S3 URL: {exc}")
            raise ValidationException(f"Could not generate upload URL: {exc}")

        # Construct public readable URL
        endpoint_base = self.public_endpoint_url or self.endpoint_url
        if endpoint_base:
            avatar_url = f"{endpoint_base.rstrip('/')}/{self.bucket_name}/{object_key}"
        elif self.region_name:
            avatar_url = f"https://{self.bucket_name}.s3.{self.region_name}.amazonaws.com/{object_key}"
        else:
            avatar_url = f"https://{self.bucket_name}.s3.amazonaws.com/{object_key}"

        return {
            "upload_url": presigned_url,
            "object_key": object_key,
            "avatar_url": avatar_url,
            "expires_in_seconds": expiration,
        }

    def validate_avatar_ownership(self, user_id: str, avatar_url_or_key: str) -> bool:
        """Ensures the avatar URL or key belongs strictly to the authenticated user's S3 namespace."""
        return self.extract_avatar_object_key(user_id, avatar_url_or_key) is not None

    def extract_avatar_object_key(self, user_id: str, avatar_url_or_key: str) -> Optional[str]:
        """Extracts and validates the user-scoped S3 object key from an avatar URL or key."""
        if not avatar_url_or_key or not user_id:
            return None

        raw = avatar_url_or_key.strip()
        expected_prefix = f"{self.avatar_prefix}/{user_id}/"

        if raw.startswith(("http://", "https://")):
            parsed = urlparse(raw)
            if not parsed.netloc:
                return None
            # Verify host matches configured S3 public endpoint or AWS S3 bucket host
            allowed_hosts = set()
            for ep in (self.public_endpoint_url, self.endpoint_url):
                if ep:
                    ep_parsed = urlparse(ep)
                    if ep_parsed.netloc:
                        allowed_hosts.add(ep_parsed.netloc.lower())
            if self.bucket_name:
                allowed_hosts.add(f"{self.bucket_name}.s3.amazonaws.com".lower())
                if self.region_name:
                    allowed_hosts.add(f"{self.bucket_name}.s3.{self.region_name}.amazonaws.com".lower())
            if allowed_hosts and parsed.netloc.lower() not in allowed_hosts:
                return None

            path = parsed.path.lstrip("/")
            if self.bucket_name and path.startswith(f"{self.bucket_name}/"):
                path = path[len(self.bucket_name) + 1 :]
        else:
            path = raw.split("?", 1)[0].split("#", 1)[0].lstrip("/")

        if ".." in path.split("/"):
            return None
        if not path.startswith(expected_prefix):
            return None
        filename = path[len(expected_prefix) :]
        if not filename or "/" in filename:
            return None
        return path

    def delete_avatar_by_url(self, user_id: str, avatar_url: str) -> bool:
        """Deletes a previous avatar object from S3/Floci if owned by the user."""
        object_key = self.extract_avatar_object_key(user_id, avatar_url)
        if not object_key or not self.bucket_name:
            return False

        try:
            self.client.delete_object(Bucket=self.bucket_name, Key=object_key)
            return True
        except Exception as exc:
            logger.warning("Failed to delete old avatar '%s' from S3: %s", object_key, exc)
            return False


s3_service = S3Service()

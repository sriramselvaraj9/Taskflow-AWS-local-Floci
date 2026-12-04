"""Base AWS Service for shared Boto3 client initialization, credential handling, and endpoints."""

from typing import Any, Dict, Optional
import boto3
from botocore.config import Config

from app.core.config import settings


class BaseAWSService:
    """Provides centralized Boto3 client initialization with typed settings."""

    def __init__(self) -> None:
        self.region_name = settings.effective_aws_region
        self.endpoint_url = settings.effective_aws_endpoint_url

    def build_client_kwargs(
        self,
        endpoint_url: Optional[str] = None,
        config: Optional[Config] = None,
    ) -> Dict[str, Any]:
        """Builds standardized kwargs for boto3.client."""
        client_kwargs: Dict[str, Any] = {}
        client_kwargs["config"] = config or Config(
            connect_timeout=2,
            read_timeout=2,
            retries={"max_attempts": 1, "mode": "standard"},
        )
        if self.region_name:
            client_kwargs["region_name"] = self.region_name

        target_endpoint = endpoint_url or self.endpoint_url
        if target_endpoint:
            client_kwargs["endpoint_url"] = target_endpoint

        if settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY:
            client_kwargs["aws_access_key_id"] = settings.AWS_ACCESS_KEY_ID
            client_kwargs["aws_secret_access_key"] = settings.AWS_SECRET_ACCESS_KEY

        return client_kwargs

    def create_boto3_client(
        self,
        service_name: str,
        endpoint_url: Optional[str] = None,
        config: Optional[Config] = None,
    ) -> Any:
        """Instantiates a Boto3 client with unified credential and endpoint resolution."""
        kwargs = self.build_client_kwargs(endpoint_url=endpoint_url, config=config)
        return boto3.client(service_name, **kwargs)

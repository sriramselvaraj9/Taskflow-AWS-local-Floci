"""Secure Secrets Manager loader for TaskFlow Backend.

Connects to AWS Secrets Manager (or Floci / LocalStack emulator), retrieves
the centralized production secret document, validates required keys, and
injects them into os.environ without ever exposing secret values in logs.
"""

import json
import logging
import os
import sys
from typing import Any, Dict, List, Optional
import boto3
from botocore.exceptions import ClientError, EndpointConnectionError

logger = logging.getLogger("taskflow.secrets")

REQUIRED_SECRETS: List[str] = [
    "JWT_SECRET",
    "DATABASE_URL",
]

OPTIONAL_SECRETS: List[str] = [
    "POSTGRES_PASSWORD",
    "BREVO_API_KEY",
    "REDIS_PASSWORD",
    "SMTP_PASS",
]


def get_secrets_manager_client():
    """Initializes a Boto3 Secrets Manager client with configurable endpoint and credentials."""
    endpoint_url = (
        os.getenv("AWS_ENDPOINT_URL")
        or os.getenv("FLOCI_ENDPOINT_URL")
        or os.getenv("LOCALSTACK_ENDPOINT_URL")
    )
    region_name = os.getenv("AWS_DEFAULT_REGION") or os.getenv("AWS_REGION")
    access_key = os.getenv("AWS_ACCESS_KEY_ID")
    secret_key = os.getenv("AWS_SECRET_ACCESS_KEY")

    client_kwargs: Dict[str, Any] = {}
    if endpoint_url:
        client_kwargs["endpoint_url"] = endpoint_url
    if region_name:
        client_kwargs["region_name"] = region_name
    if access_key and secret_key:
        client_kwargs["aws_access_key_id"] = access_key
        client_kwargs["aws_secret_access_key"] = secret_key

    return boto3.client("secretsmanager", **client_kwargs)


def fetch_secrets(
    secret_id: Optional[str] = None,
    client: Optional[Any] = None,
) -> Dict[str, str]:
    """Retrieves and parses the secret document from Secrets Manager.

    Never logs secret values. Returns a dict of key-value pairs.
    """
    target_secret_id = secret_id or os.getenv("BACKEND_SECRET_ID")
    if not target_secret_id:
        raise ValueError("BACKEND_SECRET_ID environment variable is required to fetch secrets.")
    sm_client = client or get_secrets_manager_client()

    print(f"[INFO] Fetching secrets from Secrets Manager (SecretId: {target_secret_id})...")

    try:
        response = sm_client.get_secret_value(SecretId=target_secret_id)
    except EndpointConnectionError as exc:
        print(f"[ERROR] Cannot connect to Secrets Manager endpoint: {exc}", file=sys.stderr)
        raise
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "Unknown")
        msg = exc.response.get("Error", {}).get("Message", str(exc))
        print(f"[ERROR] Secrets Manager ClientError ({code}): {msg}", file=sys.stderr)
        raise

    raw_secret = response.get("SecretString")
    if not raw_secret:
        raise ValueError(f"Secret '{target_secret_id}' contains no SecretString payload.")

    try:
        secrets_dict = json.loads(raw_secret)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Secret payload for '{target_secret_id}' is not valid JSON: {exc}")

    if not isinstance(secrets_dict, dict):
        raise ValueError(f"Secret payload must be a JSON object, got {type(secrets_dict).__name__}")

    # Validate required secrets
    missing = [key for key in REQUIRED_SECRETS if not secrets_dict.get(key)]
    if missing:
        raise ValueError(f"Missing mandatory secret key(s) in payload: {', '.join(missing)}")

    print(f"[SUCCESS] Successfully retrieved and parsed secret '{target_secret_id}'.")
    return {k: str(v) for k, v in secrets_dict.items()}


def load_secrets_into_env(
    secret_id: Optional[str] = None,
    override: bool = False,
) -> Dict[str, str]:
    """Fetches secrets and loads them into os.environ.

    If override is False, existing non-empty environment variables take precedence.
    Never logs secret values.
    """
    secrets = fetch_secrets(secret_id=secret_id)
    loaded_keys: List[str] = []

    for key, val in secrets.items():
        if override or not os.getenv(key):
            os.environ[key] = val
            loaded_keys.append(key)

    print(f"[SUCCESS] Loaded {len(loaded_keys)} secrets into environment: {', '.join(loaded_keys)}")
    return secrets


if __name__ == "__main__":
    try:
        load_secrets_into_env()
        print("[SUCCESS] Backend secrets check and injection completed successfully.")
        sys.exit(0)
    except Exception as err:
        print(f"[ERROR] Failed to load backend secrets: {err}", file=sys.stderr)
        sys.exit(1)

"""Amazon SQS / Floci Activity & Audit Log Producer.

Serializes audit events to structured JSON payloads and delivers them to the
centralized SQS activity queue for asynchronous batch persistence.
"""

from datetime import datetime, timezone
import json
import logging
from typing import Any, Dict, Optional
import uuid
from botocore.config import Config

from app.core.config import settings
from app.services.base_aws import BaseAWSService

logger = logging.getLogger("taskflow.sqs_producer")


class SQSActivityProducer(BaseAWSService):
    """Delivers audit log event messages asynchronously to AWS SQS."""

    def __init__(self) -> None:
        super().__init__()
        self.queue_name = settings.SQS_ACTIVITY_QUEUE_NAME
        self._client: Any = None
        self._queue_url: Optional[str] = None

    @property
    def client(self) -> Any:
        """creates and returns the Boto3 SQS client."""
        if self._client is None:
            sqs_config = Config(
                connect_timeout=2,
                read_timeout=2,
                retries={"max_attempts": 1, "mode": "standard"},
            )
            self._client = self.create_boto3_client("sqs", config=sqs_config)
        return self._client

    def get_queue_url(self) -> str:
        """Resolves and caches the queue URL by name."""
        if not self._queue_url:
            if settings.SQS_ACTIVITY_QUEUE_URL:
                self._queue_url = settings.SQS_ACTIVITY_QUEUE_URL
            else:
                if not self.queue_name:
                    raise ValueError("SQS_ACTIVITY_QUEUE_NAME must be configured in environment or settings.")
                response = self.client.get_queue_url(QueueName=self.queue_name)
                self._queue_url = response["QueueUrl"]
        return self._queue_url

    def send_activity_event(
        self,
        action: Any,
        details: str,
        user_id: str,
        user_name: str,
        user_role: str,
        project_id: Optional[str] = None,
        task_id: Optional[str] = None,
        event_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Constructs a structured audit event and sends it to the SQS queue."""
        unique_event_id = event_id or f"evt_{uuid.uuid4().hex}"
        action_val = action.value if hasattr(action, "value") else str(action)

        event_payload = {
            "event_id": unique_event_id,
            "action": action_val,
            "details": details,
            "user_id": user_id,
            "user_name": user_name,
            "user_role": user_role,
            "project_id": project_id,
            "task_id": task_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        message_body = json.dumps(event_payload)

        try:
            queue_url = self.get_queue_url()
            response = self.client.send_message(
                QueueUrl=queue_url,
                MessageBody=message_body,
                MessageAttributes={
                    "EventType": {
                        "DataType": "String",
                        "StringValue": "ActivityLog",
                    },
                    "Action": {
                        "DataType": "String",
                        "StringValue": action_val,
                    },
                },
            )
            message_id = response.get("MessageId", "unknown")
            logger.debug(f"Enqueued activity event {unique_event_id} to SQS (msg_id: {message_id})")
            return {
                "success": True,
                "event_id": unique_event_id,
                "message_id": message_id,
            }
        except Exception as exc:
            logger.error(f"Failed to publish activity event {unique_event_id} to SQS: {exc}")
            return {
                "success": False,
                "event_id": unique_event_id,
                "error": str(exc),
            }


sqs_producer = SQSActivityProducer()

 
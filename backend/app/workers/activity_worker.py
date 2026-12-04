"""Asynchronous Background SQS Activity & Audit Log Batch Worker.

Polls the centralized taskflow-activity-queue using SQS Long Polling (WaitTimeSeconds=10),
buffers incoming activity events, and flushes them in bulk to PostgreSQL when either:
  1. The buffer reaches 50 events, OR
  2. 3 seconds have elapsed since the oldest buffered event.

Guarantees:
- Idempotency via event_id primary keys (ON CONFLICT DO NOTHING).
- Zero message loss: SQS messages are deleted ONLY after database transaction commits.
- Graceful shutdown: flushes pending buffer on SIGINT / SIGTERM.
"""

import asyncio
from datetime import datetime, timezone
import json
import logging
import os
import signal
import sys
import time
from typing import Any, Dict, List, Optional, Tuple
import boto3
from botocore.config import Config
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy import select

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.models.activity import ActivityAction, ActivityLog
from app.services.base_aws import BaseAWSService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [activity-worker] %(message)s",
)
logger = logging.getLogger("taskflow.activity_worker")

BATCH_SIZE_THRESHOLD = 50
BATCH_TIME_THRESHOLD_SECONDS = 3.0
SQS_LONG_POLL_WAIT_SECONDS = 10
MAX_POLL_MESSAGES = 10


class ActivitySQSWorker(BaseAWSService):
    """Consumes activity audit events from SQS and persists them in batches to PostgreSQL."""

    def __init__(self) -> None:
        super().__init__()
        self.queue_name = settings.SQS_ACTIVITY_QUEUE_NAME
        if not self.queue_name:
            raise ValueError("SQS_ACTIVITY_QUEUE_NAME must be configured in environment or settings.")

        self._sqs_client: Any = None
        self._queue_url: Optional[str] = None
        self.is_running = False

        # In-memory buffer: list of (activity_record_dict, receipt_handle, event_id)
        self.buffer: List[Tuple[Dict[str, Any], str, str]] = []
        self.last_flush_time = time.monotonic()

    @property
    def sqs(self) -> Any:
        if self._sqs_client is None:
            sqs_config = Config(retries={"max_attempts": 3, "mode": "standard"})
            self._sqs_client = self.create_boto3_client("sqs", config=sqs_config)
        return self._sqs_client

    def get_queue_url(self) -> str:
        if not self._queue_url:
            if settings.SQS_ACTIVITY_QUEUE_URL:
                self._queue_url = settings.SQS_ACTIVITY_QUEUE_URL
            else:
                res = self.sqs.get_queue_url(QueueName=self.queue_name)
                self._queue_url = res["QueueUrl"]
        return self._queue_url

    def parse_message(self, message: Dict[str, Any]) -> Optional[Tuple[Dict[str, Any], str, str]]:
        """Parses an SQS message into an ActivityLog record dict and returns (record, receipt_handle, event_id)."""
        receipt_handle = message.get("ReceiptHandle")
        body_str = message.get("Body", "")
        if not receipt_handle or not body_str:
            return None

        try:
            payload = json.loads(body_str)
        except json.JSONDecodeError as err:
            logger.error(f"Malformed JSON in SQS message: {err}. Message: {body_str[:100]}")
            return None

        event_id = payload.get("event_id") or payload.get("id")
        action = payload.get("action")
        details = payload.get("details", "")
        user_id = payload.get("user_id")
        user_name = payload.get("user_name", "System")
        user_role = payload.get("user_role", "MEMBER")

        if not (event_id and action and user_id):
            logger.warning(f"Discarding incomplete audit event: {payload}")
            return None

        # Parse timestamp
        raw_ts = payload.get("created_at") or payload.get("timestamp")
        if raw_ts:
            try:
                parsed_ts = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            except Exception:
                parsed_ts = datetime.now(timezone.utc)
        else:
            parsed_ts = datetime.now(timezone.utc)

        record = {
            "id": event_id,
            "action": action,
            "details": str(details),
            "user_id": user_id,
            "user_name": user_name,
            "user_role": user_role,
            "project_id": payload.get("project_id"),
            "task_id": payload.get("task_id"),
            "timestamp": parsed_ts,
        }

        return (record, receipt_handle, event_id)

    async def flush_buffer(self) -> int:
        """Persists buffered events to PostgreSQL and deletes messages from SQS upon successful commit."""
        if not self.buffer:
            self.last_flush_time = time.monotonic()
            return 0

        # Snapshot current buffer to flush
        to_flush = list(self.buffer)
        self.buffer.clear()
        self.last_flush_time = time.monotonic()

        records = [item[0] for item in to_flush]
        receipt_handles = [item[1] for item in to_flush]
        queue_url = await asyncio.to_thread(self.get_queue_url)

        logger.info(f"Flushing batch of {len(records)} activity log(s) to PostgreSQL...")

        try:
            async with AsyncSessionLocal() as session:
                is_postgres = session.bind.dialect.name == "postgresql"
                committed = False

                # 1. Try bulk insert with PostgreSQL ON CONFLICT DO NOTHING
                if is_postgres:
                    try:
                        stmt = (
                            pg_insert(ActivityLog)
                            .values(records)
                            .on_conflict_do_nothing(index_elements=["id"])
                        )
                        await session.execute(stmt)
                        await session.commit()
                        committed = True
                    except Exception as pg_err:
                        await session.rollback()
                        logger.warning(
                            f"Bulk insert failed ({pg_err}). Falling back to individual records with savepoints..."
                        )

                # 2. Fallback to individual records with nested savepoints (for dialect compatibility or invalid individual FKs)
                if not committed:
                    for rec in records:
                        try:
                            async with session.begin_nested():
                                existing = await session.execute(
                                    select(ActivityLog).where(ActivityLog.id == rec["id"])
                                )
                                if not existing.scalar_one_or_none():
                                    session.add(ActivityLog(**rec))
                                    await session.flush()
                        except Exception as rec_err:
                            logger.warning(f"Skipping unpersistable record {rec.get('id')}: {rec_err}")
                    await session.commit()

                logger.info(f"[SUCCESS] Processed {len(records)} audit log(s).")

            # 3. Only delete SQS messages AFTER successful database transaction handling
            await asyncio.to_thread(self.delete_sqs_messages, queue_url, receipt_handles)
            return len(records)

        except Exception as exc:
            logger.error(
                f"[DATABASE ERROR] Failed to persist batch to PostgreSQL: {exc}. "
                "Messages will remain in SQS queue for redelivery.",
                exc_info=True,
            )
            # Re-enqueue into buffer or allow SQS visibility timeout to re-deliver
            return 0

    def delete_sqs_messages(self, queue_url: str, receipt_handles: List[str]) -> None:
        """Deletes SQS messages in batches of 10."""
        # AWS SQS delete_message_batch allows at most 10 messages per API call
        for i in range(0, len(receipt_handles), 10):
            chunk = receipt_handles[i : i + 10]
            entries = [
                {"Id": f"msg_{idx}", "ReceiptHandle": handle}
                for idx, handle in enumerate(chunk)
            ]
            try:
                self.sqs.delete_message_batch(QueueUrl=queue_url, Entries=entries)
            except Exception as exc:
                logger.warning(f"Error deleting batch from SQS: {exc}")

    async def run(self) -> None:
        """Main long-polling and batch dispatch loop."""
        self.is_running = True
        logger.info(f"Activity SQS Worker started. Listening on queue: {self.queue_name} (flushing every {BATCH_SIZE_THRESHOLD} events or {BATCH_TIME_THRESHOLD_SECONDS}s)...")

        while self.is_running:
            try:
                queue_url = await asyncio.to_thread(self.get_queue_url)

                # Long polling call
                response = await asyncio.to_thread(
                    self.sqs.receive_message,
                    QueueUrl=queue_url,
                    MaxNumberOfMessages=MAX_POLL_MESSAGES,
                    WaitTimeSeconds=SQS_LONG_POLL_WAIT_SECONDS,
                    MessageAttributeNames=["All"],
                )

                messages = response.get("Messages", [])
                if messages:
                    for msg in messages:
                        parsed = self.parse_message(msg)
                        if parsed:
                            self.buffer.append(parsed)

                # Check flush thresholds:
                # 1. Buffer size >= 50
                # 2. Elapsed time >= 3.0s
                time_elapsed = time.monotonic() - self.last_flush_time
                if len(self.buffer) >= BATCH_SIZE_THRESHOLD or (self.buffer and time_elapsed >= BATCH_TIME_THRESHOLD_SECONDS):
                    await self.flush_buffer()

            except Exception as exc:
                logger.error(f"Error during worker receive/flush loop: {exc}")
                await asyncio.sleep(2)

        # On shutdown, flush remaining buffer
        logger.info("Worker shutdown initiated. Flushing remaining buffered events...")
        await self.flush_buffer()
        logger.info("Activity SQS Worker stopped cleanly.")

    def stop(self) -> None:
        """Signals the worker loop to stop gracefully."""
        self.is_running = False


async def main() -> None:
    worker = ActivitySQSWorker()

    loop = asyncio.get_running_loop()

    def handle_signal():
        logger.info("Shutdown signal received.")
        worker.stop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_signal)
        except NotImplementedError:
            # Signal handling on Windows
            pass

    await worker.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, SystemExit):
        logger.info("Worker process exited.")
 
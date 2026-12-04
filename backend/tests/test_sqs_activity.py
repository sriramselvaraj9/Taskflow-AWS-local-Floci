"""Unit and integration tests for Phase 3: SQS Activity & Audit Log Streaming."""

import json
from unittest.mock import MagicMock
import pytest
from app.models.activity import ActivityAction
from app.services.sqs_producer import SQSActivityProducer
from app.workers.activity_worker import ActivitySQSWorker


def test_sqs_producer_payload_structure():
    """Verify JSON structure, action formatting, and event_id generation."""
    producer = SQSActivityProducer()
    mock_sqs = MagicMock()
    mock_sqs.send_message.return_value = {"MessageId": "msg-12345"}
    mock_sqs.get_queue_url.return_value = {"QueueUrl": "http://localhost:4566/000000000000/taskflow-activity-queue"}
    producer._client = mock_sqs

    result = producer.send_activity_event(
        action=ActivityAction.TASK_STATUS_CHANGED,
        details="Task moved from IN_PROGRESS to DONE",
        user_id="usr_123",
        user_name="Alice Admin",
        user_role="ADMIN",
        project_id="prj_456",
        task_id="tsk_789",
    )

    assert result["success"] is True
    assert result["message_id"] == "msg-12345"
    assert result["event_id"].startswith("evt_")

    # Inspect call args sent to send_message
    mock_sqs.send_message.assert_called_once()
    call_kwargs = mock_sqs.send_message.call_args[1]
    body = json.loads(call_kwargs["MessageBody"])

    assert body["event_id"] == result["event_id"]
    assert body["action"] == "TASK_STATUS_CHANGED"
    assert body["details"] == "Task moved from IN_PROGRESS to DONE"
    assert body["user_id"] == "usr_123"
    assert body["user_name"] == "Alice Admin"
    assert body["user_role"] == "ADMIN"
    assert body["project_id"] == "prj_456"
    assert body["task_id"] == "tsk_789"
    assert "created_at" in body


def test_activity_worker_message_parsing():
    """Verify worker parses SQS message envelope correctly."""
    worker = ActivitySQSWorker()
    sample_payload = {
        "event_id": "evt_abc123",
        "action": "TASK_CREATED",
        "details": "Created task Fix Auth Bug",
        "user_id": "usr_999",
        "user_name": "Bob Builder",
        "user_role": "MEMBER",
        "project_id": "prj_001",
        "task_id": "tsk_002",
        "created_at": "2026-11-23T12:00:00Z",
    }
    sqs_message = {
        "MessageId": "msg-001",
        "ReceiptHandle": "receipt-handle-token-abc",
        "Body": json.dumps(sample_payload),
    }

    parsed = worker.parse_message(sqs_message)
    assert parsed is not None
    record, receipt_handle, event_id = parsed

    assert event_id == "evt_abc123"
    assert receipt_handle == "receipt-handle-token-abc"
    assert record["id"] == "evt_abc123"
    assert record["action"] == "TASK_CREATED"
    assert record["user_id"] == "usr_999"
    assert record["project_id"] == "prj_001"
    assert record["task_id"] == "tsk_002"


def test_activity_worker_malformed_message_handling():
    """Verify worker safely discards corrupted or incomplete messages without crashing."""
    worker = ActivitySQSWorker()

    # 1. Invalid JSON body
    bad_json_msg = {"ReceiptHandle": "r1", "Body": "INVALID_JSON_DATA"}
    assert worker.parse_message(bad_json_msg) is None

    # 2. Incomplete payload missing mandatory fields
    incomplete_msg = {"ReceiptHandle": "r2", "Body": json.dumps({"action": "TASK_CREATED"})}
    assert worker.parse_message(incomplete_msg) is None

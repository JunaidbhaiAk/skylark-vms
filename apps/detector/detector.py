import cv2
import json
import logging
import numpy as np
import signal
import uuid
from datetime import datetime, timezone

from confluent_kafka import KafkaError
from kafka_client import make_consumer, make_producer
from model import load_model

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
log = logging.getLogger(__name__)

running = True


def _handle_shutdown(sig, frame):
    global running
    log.info("Signal %s received, shutting down...", sig)
    running = False


signal.signal(signal.SIGTERM, _handle_shutdown)
signal.signal(signal.SIGINT, _handle_shutdown)


def main() -> None:
    detector = load_model()
    log.info("YOLOv8n ONNX detector ready (no PyTorch)")

    consumer = make_consumer()
    producer = make_producer()
    consumer.subscribe(["cam.frames"])
    log.info("Subscribed to cam.frames, waiting for frames...")

    frames_seen = 0
    detections_produced = 0

    while running:
        msg = consumer.poll(timeout=1.0)

        if msg is None:
            continue

        if msg.error():
            if msg.error().code() != KafkaError._PARTITION_EOF:
                log.error("Kafka consumer error: %s", msg.error())
            continue

        headers = dict(msg.headers() or [])
        camera_id = headers.get("cameraId", b"unknown").decode()

        jpeg_bytes = msg.value()
        if not jpeg_bytes:
            continue

        arr = np.frombuffer(jpeg_bytes, np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            log.warning("[%s] Failed to decode JPEG, skipping frame", camera_id)
            continue

        frames_seen += 1
        if frames_seen % 50 == 1:
            log.info("[%s] frame #%d received (%dx%d), running inference...", camera_id, frames_seen, frame.shape[1], frame.shape[0])

        boxes = detector.detect(frame)

        if not boxes:
            if frames_seen % 100 == 0:
                log.info("[%s] frame #%d — no persons detected (total frames=%d)", camera_id, frames_seen, frames_seen)
            continue

        event = {
            "eventId": str(uuid.uuid4()),
            "cameraId": camera_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "confidence": max(b["confidence"] for b in boxes),
            "personCount": len(boxes),
            "boundingBoxes": boxes,
            "frameWidth": int(frame.shape[1]),
            "frameHeight": int(frame.shape[0]),
        }

        producer.produce(
            "cam.detected",
            key=camera_id,
            value=json.dumps(event).encode(),
        )
        producer.poll(0)
        detections_produced += 1

        if detections_produced % 10 == 0:
            log.info(
                "[%s] frames=%d detections=%d | persons=%d conf=%.2f",
                camera_id,
                frames_seen,
                detections_produced,
                event["personCount"],
                event["confidence"],
            )

    consumer.close()
    producer.flush(timeout=5)
    log.info("Shutdown complete. frames=%d detections=%d", frames_seen, detections_produced)


if __name__ == "__main__":
    main()

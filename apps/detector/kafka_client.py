import os
from confluent_kafka import Consumer, Producer

KAFKA_BROKERS = os.environ.get("KAFKA_BROKERS", "localhost:9092")


def make_consumer() -> Consumer:
    return Consumer({
        "bootstrap.servers": KAFKA_BROKERS,
        "group.id": "detector-group",
        "auto.offset.reset": "latest",
        "fetch.min.bytes": 65536,
        "enable.auto.commit": True,
        "session.timeout.ms": 30000,
    })


def make_producer() -> Producer:
    return Producer({
        "bootstrap.servers": KAFKA_BROKERS,
        "linger.ms": 5,
        "acks": "1",
    })

#!/bin/bash
set -e

BROKER="kafka:29092"

echo "Waiting for Kafka..."
until kafka-topics --bootstrap-server $BROKER --list > /dev/null 2>&1; do
  sleep 2
done
echo "Kafka ready."

kafka-topics --create --if-not-exists \
  --bootstrap-server $BROKER \
  --topic cam.frames \
  --partitions 10 \
  --replication-factor 1 \
  --config retention.ms=60000

kafka-topics --create --if-not-exists \
  --bootstrap-server $BROKER \
  --topic cam.detected \
  --partitions 4 \
  --replication-factor 1

kafka-topics --create --if-not-exists \
  --bootstrap-server $BROKER \
  --topic cam.commands \
  --partitions 4 \
  --replication-factor 1

echo "Topics created:"
kafka-topics --bootstrap-server $BROKER --list

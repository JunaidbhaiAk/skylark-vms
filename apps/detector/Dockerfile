# syntax=docker/dockerfile:1.6

# Stage 1: export yolov8n.onnx (build-time only, discarded)
FROM python:3.11-slim AS model-exporter

WORKDIR /export

# OpenCV system libs needed by ultralytics' opencv-python dep
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libxcb1

# CPU-only torch + onnx exporter.
# --index-url (NOT --extra-index-url) forces pip to use CPU index ONLY,
# stripping CUDA/triton/nccl wheels (~2 GB saved + avoids triton hash mismatches).
# Install torch first from CPU index, then ultralytics+onnx from pypi.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --index-url https://download.pytorch.org/whl/cpu \
        torch==2.5.1 torchvision==0.20.1
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install ultralytics==8.2.0 onnx

RUN python -c "from ultralytics import YOLO; YOLO('yolov8n.pt').export(format='onnx', imgsz=640)"


# Stage 2: runtime — slim, onnxruntime only, no torch
FROM python:3.11-slim

WORKDIR /app

# libgl1 + libglib2.0-0: opencv-python-headless still needs these
# libgomp1: OpenMP for onnxruntime multi-threaded CPU inference
# build-essential: needed for confluent-kafka wheel fallback on slim
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    build-essential

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

# Copy the exported ONNX model from stage 1
COPY --from=model-exporter /export/yolov8n.onnx .

COPY . .

CMD ["python", "detector.py"]

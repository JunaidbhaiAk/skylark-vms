# Skylark Labs — Implementation Plan
### Real-Time Camera Surveillance Dashboard with Person Detection

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Repo & Monorepo Structure](#repo--monorepo-structure)
3. [Shared Event Contract](#shared-event-contract)
4. [Service 1 — Frontend (React + TypeScript)](#service-1--frontend-react--typescript)
5. [Service 2 — Backend API (Bun + Hono)](#service-2--backend-api-bun--hono)
6. [Service 3 — Worker (Node.js)](#service-3--worker-nodejs)
7. [Service 4 — Detector (Python + YOLOv8)](#service-4--detector-python--yolov8)
8. [Kafka Topics & Message Schemas](#kafka-topics--message-schemas)
9. [Database Schema (Postgres)](#database-schema-postgres)
10. [Docker Compose](#docker-compose)
11. [Implementation Order & Milestones](#implementation-order--milestones)
12. [Tech Decisions & Justifications](#tech-decisions--justifications)
13. [Scalability Notes](#scalability-notes)
14. [README Checklist](#readme-checklist)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser                                                        │
│  React (TypeScript)                                             │
│  - Auth pages (login/signup)                                    │
│  - Camera CRUD                                                  │
│  - Dashboard grid (WebRTC tiles)                                │
│  - WebSocket alerts + stats                                     │
└────────┬──────────────────────────────┬────────────────────────┘
         │ REST/JWT                     │ WebRTC (direct)
         │ WebSocket                    │ from Node worker
         ▼                             ▼
┌─────────────────────┐       ┌────────────────────────────────┐
│  Bun + Hono (API)   │       │  Node.js Worker                │
│  - JWT auth         │◄─────►│  - One stream manager per cam  │
│  - Camera CRUD      │ HTTP  │  - ffmpeg RTSP → raw frames    │
│  - Alerts store     │ cmd   │  - YOLOv8 via Python sidecar   │
│  - WS broadcaster   │       │  - WebRTC via mediasoup        │
│  - Kafka consumer   │       │  - Kafka producer              │
│    (detected topic) │       │    (frames + detected topics)  │
└────────┬────────────┘       └──────────────┬─────────────────┘
         │ SQL                               │ Kafka produce/consume
         ▼                                   ▼
┌─────────────────────┐       ┌────────────────────────────────┐
│  Postgres           │       │  Kafka                         │
│  users              │       │  topic: cam.frames             │
│  cameras            │       │  topic: cam.detected           │
│  alerts             │       │  topic: cam.commands           │
└─────────────────────┘       └──────────────┬─────────────────┘
                                              │ consume frames
                                              ▼
                                ┌─────────────────────────────┐
                                │  Python Detector            │
                                │  - YOLOv8n (person only)    │
                                │  - Kafka consumer+producer  │
                                └─────────────────────────────┘
```

**Data flows:**

- **Control flow:** React → Bun REST → Node worker (HTTP `POST /cameras/:id/start`)
- **Video flow:** Node worker → WebRTC → React (direct, bypasses Kafka for latency)
- **Frame flow:** Node worker → Kafka `cam.frames` → Python detector
- **Detection flow:** Python → Kafka `cam.detected` → Bun → WebSocket → React
- **Commands flow:** Bun → Kafka `cam.commands` → Node worker (optional, for scaling)

---

## Repo & Monorepo Structure

```
skylark-surveillance/
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
├── README.md
├── PLAN.md
│
├── packages/
│   └── shared-types/          # shared TypeScript types + event schemas
│       ├── src/
│       │   ├── events.ts      # Kafka message types
│       │   ├── api.ts         # REST request/response types
│       │   └── index.ts
│       └── package.json
│
├── apps/
│   ├── frontend/              # React + TypeScript + Vite
│   ├── api/                   # Bun + Hono
│   ├── worker/                # Node.js stream worker
│   └── detector/              # Python + YOLOv8
│
└── infra/
    ├── postgres/
    │   └── init.sql
    ├── kafka/
    │   └── create-topics.sh
    └── k8s/                   # (bonus) Kubernetes manifests
```

Use **pnpm workspaces** to share types between `frontend`, `api`, and `worker`.

---

## Shared Event Contract

**This is the single most important design decision. Define it first, never change it without updating all four services.**

File: `packages/shared-types/src/events.ts`

```typescript
// Every Kafka message and WebSocket push uses these exact shapes.

export interface DetectionEvent {
  eventId: string;          // uuid v4
  cameraId: string;         // uuid — FK to cameras table
  timestamp: string;        // ISO 8601 UTC
  confidence: number;       // 0.0 – 1.0
  personCount: number;
  boundingBoxes: BoundingBox[];
  frameWidth: number;
  frameHeight: number;
}

export interface BoundingBox {
  x: number;                // pixels from left
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export interface CameraStats {
  cameraId: string;
  fps: number;
  detectionsPerMinute: number;
  streamState: StreamState;
  updatedAt: string;        // ISO 8601 UTC
}

export type StreamState =
  | "idle"
  | "connecting"
  | "live"
  | "stopping"
  | "stopped"
  | "error";

export interface CameraCommand {
  commandId: string;        // uuid
  cameraId: string;
  action: "start" | "stop";
  rtspUrl: string;
  issuedAt: string;
}

// Kafka topic → message type mapping (documentation only)
// cam.frames     → raw binary (JPEG bytes), key = cameraId
// cam.detected   → DetectionEvent (JSON)
// cam.commands   → CameraCommand (JSON)
```

---

## Service 1 — Frontend (React + TypeScript)

### Stack

- Vite + React 18 + TypeScript
- TanStack Query (server state)
- Zustand (client state: auth, ws, camera states)
- React Router v6
- mediasoup-client (WebRTC)
- shadcn/ui + Tailwind CSS

### Pages & Routes

```
/login                  — public
/signup                 — public
/dashboard              — protected, camera grid
/cameras                — protected, CRUD list
/cameras/:id            — protected, single camera detail + alerts
```

### File Structure

```
apps/frontend/src/
├── api/
│   ├── auth.ts             # login, signup, refresh
│   ├── cameras.ts          # CRUD calls
│   └── alerts.ts           # fetch with filters + pagination
├── components/
│   ├── layout/
│   │   ├── AppShell.tsx
│   │   └── Sidebar.tsx
│   ├── camera/
│   │   ├── CameraGrid.tsx      # responsive grid of tiles
│   │   ├── CameraTile.tsx      # video + state overlay + alerts
│   │   ├── VideoPlayer.tsx     # mediasoup WebRTC consumer
│   │   ├── StreamStateBadge.tsx
│   │   └── AlertsFeed.tsx      # per-tile recent detections
│   ├── forms/
│   │   ├── CameraForm.tsx      # create + edit
│   │   └── LoginForm.tsx
│   └── ui/                 # shadcn re-exports
├── hooks/
│   ├── useWebSocket.ts     # singleton WS connection, message dispatch
│   ├── useWebRTC.ts        # mediasoup peer connection per camera
│   ├── useCameraStats.ts   # subscribes to WS stats updates
│   └── useAlerts.ts        # TanStack Query + WS invalidation
├── store/
│   ├── authStore.ts        # JWT token, user
│   ├── cameraStore.ts      # stream states per cameraId
│   └── wsStore.ts          # WS connection state
├── pages/
│   ├── LoginPage.tsx
│   ├── DashboardPage.tsx
│   └── CamerasPage.tsx
├── router.tsx
└── main.tsx
```

### Key Implementation Details

**WebSocket message handling** — one connection, fan out by type:

```typescript
// hooks/useWebSocket.ts
type WSMessage =
  | { type: "detection"; payload: DetectionEvent }
  | { type: "stats"; payload: CameraStats }
  | { type: "stream_state"; payload: { cameraId: string; state: StreamState } };

// On message: update Zustand stores + invalidate TanStack Query cache
```

**WebRTC per tile** — mediasoup-client:

```typescript
// hooks/useWebRTC.ts
// 1. GET /cameras/:id/webrtc-params  → get mediasoup router RTP capabilities
// 2. Create Device, load capabilities
// 3. POST /cameras/:id/webrtc-transport → create recv transport
// 4. transport.consume() → get MediaStreamTrack
// 5. Attach to <video> ref
```

**Camera tile states** — drive UI purely from `StreamState`:

| State | UI |
|---|---|
| `idle` | Grey overlay, "Start" button |
| `connecting` | Spinner overlay |
| `live` | Clean video, FPS badge |
| `stopped` | Grey overlay, "Start" button |
| `error` | Red border, error message, retry button |

**Alert deduplication (bonus)** — in the WS handler, skip `DetectionEvent` if a detection for the same `cameraId` arrived within the last 3 seconds.

---

## Service 2 — Backend API (Bun + Hono)

### Stack

- Bun runtime
- Hono (routing, middleware)
- drizzle-orm + postgres driver
- jose (JWT — RS256, access + refresh tokens)
- kafkajs (Kafka consumer)
- zod (validation everywhere)

### File Structure

```
apps/api/src/
├── db/
│   ├── schema.ts           # drizzle schema (users, cameras, alerts)
│   ├── migrations/         # drizzle-kit generated
│   └── index.ts            # pool setup
├── routes/
│   ├── auth.ts             # POST /auth/login, /auth/signup, /auth/refresh
│   ├── cameras.ts          # GET/POST/PUT/DELETE /cameras
│   ├── alerts.ts           # GET /alerts (filter, paginate)
│   └── webrtc.ts           # GET /cameras/:id/webrtc-params (proxy to worker)
├── middleware/
│   ├── auth.ts             # JWT verify, attach user to ctx
│   └── errorHandler.ts
├── kafka/
│   ├── consumer.ts         # consume cam.detected → save alert + broadcast WS
│   └── topics.ts           # topic name constants (import from shared-types)
├── ws/
│   ├── broadcaster.ts      # WS connection registry + broadcast by cameraId
│   └── handler.ts          # upgrade handler, auth via token in query param
├── services/
│   ├── cameraService.ts    # business logic, calls worker HTTP
│   └── alertService.ts     # deduplication, rate limiting (bonus)
└── index.ts                # app bootstrap
```

### REST API Endpoints

```
POST   /auth/signup                     body: { username, password }
POST   /auth/login                      body: { username, password }
POST   /auth/refresh                    body: { refreshToken }

GET    /cameras                         → Camera[]  (scoped to user)
POST   /cameras                         body: CreateCameraDto
PUT    /cameras/:id                     body: UpdateCameraDto
DELETE /cameras/:id
POST   /cameras/:id/start               → triggers worker
POST   /cameras/:id/stop                → triggers worker

GET    /alerts                          ?cameraId=&from=&to=&page=&limit=
GET    /cameras/:id/webrtc-params       → proxied from worker (mediasoup caps)
POST   /cameras/:id/webrtc-transport    → proxied from worker
```

### Kafka Consumer Logic

```typescript
// kafka/consumer.ts
// Group ID: "api-service"
// Topic: cam.detected

consumer.run({
  eachMessage: async ({ message }) => {
    const event: DetectionEvent = JSON.parse(message.value.toString());

    // 1. Deduplicate: skip if same cameraId detected < 3s ago
    if (await isDuplicate(event)) return;

    // 2. Save to postgres alerts table
    await db.insert(alerts).values({ ...event });

    // 3. Broadcast to all WS clients watching this camera
    wsRegistry.broadcast(event.cameraId, {
      type: "detection",
      payload: event,
    });

    // 4. Update per-camera stats and broadcast
    await updateStats(event.cameraId);
  },
});
```

### Worker Control — Camera Start/Stop

```typescript
// services/cameraService.ts
const WORKER_URL = process.env.WORKER_URL; // http://worker:3001

async function startCamera(cameraId: string) {
  const camera = await db.query.cameras.findFirst({ where: eq(cameras.id, cameraId) });
  await fetch(`${WORKER_URL}/streams/${cameraId}/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rtspUrl: camera.rtspUrl, cameraId }),
  });
  await db.update(cameras).set({ streamState: "connecting" }).where(eq(cameras.id, cameraId));
}
```

### Auth Design

- RS256 JWT (asymmetric — easier to verify in worker if needed later)
- Access token: 15 min
- Refresh token: 7 days, stored in `refresh_tokens` table
- WS auth: token passed as `?token=` query param on upgrade

---

## Service 3 — Worker (Node.js)

### Stack

- Node.js 20 (LTS)
- TypeScript + tsx
- mediasoup (WebRTC SFU — server-side)
- fluent-ffmpeg + ffmpeg binary (RTSP ingest)
- kafkajs (producer)
- express (control HTTP API)
- node-fetch (HTTP to Python detector — optional if using Kafka only)

### File Structure

```
apps/worker/src/
├── streams/
│   ├── StreamManager.ts    # registry: cameraId → StreamSession
│   ├── StreamSession.ts    # one RTSP+WebRTC+Kafka session per camera
│   ├── RtspIngestor.ts     # ffmpeg child process, emits frames
│   └── FrameQueue.ts       # in-memory backpressure queue (max 10 frames)
├── webrtc/
│   ├── MediasoupRouter.ts  # one mediasoup Worker + Router
│   ├── ProducerManager.ts  # one Producer per camera
│   └── TransportManager.ts # manage recv transports per browser peer
├── kafka/
│   └── producer.ts         # produce to cam.frames + cam.detected
├── routes/
│   ├── streams.ts          # POST /streams/:id/start, /stop
│   └── webrtc.ts           # GET /webrtc/capabilities, POST /webrtc/transport
├── config.ts
└── index.ts
```

### StreamSession Lifecycle

```typescript
// streams/StreamSession.ts

class StreamSession extends EventEmitter {
  private ffmpeg: ChildProcess | null = null;
  private producerTransport: Transport | null = null;
  private videoProducer: Producer | null = null;
  private frameQueue: FrameQueue;

  async start(rtspUrl: string) {
    this.setState("connecting");

    // 1. Start ffmpeg → pipe JPEG frames
    this.ffmpeg = spawnFfmpeg(rtspUrl);
    this.ffmpeg.stdout.on("data", (chunk) => this.frameQueue.push(chunk));

    // 2. Create mediasoup plain transport → producer
    this.videoProducer = await this.setupWebRTC();

    // 3. Drain frame queue → mediasoup + Kafka
    this.frameQueue.on("frame", async (jpeg) => {
      await this.pushToMediasoup(jpeg);          // WebRTC viewers
      await kafkaProducer.send("cam.frames", jpeg, this.cameraId); // detector
    });

    this.setState("live");
  }

  stop() {
    this.ffmpeg?.kill("SIGTERM");
    this.videoProducer?.close();
    this.frameQueue.clear();
    this.setState("stopped");
  }

  // Isolated: crash here only affects this camera
  private onError(err: Error) {
    console.error(`[${this.cameraId}] stream error:`, err.message);
    this.stop();
    this.setState("error");
    // API will see the state change via Kafka cam.commands ack or polling
  }
}
```

### ffmpeg RTSP → JPEG frames

```typescript
// streams/RtspIngestor.ts
function spawnFfmpeg(rtspUrl: string): ChildProcess {
  return spawn("ffmpeg", [
    "-rtsp_transport", "tcp",        // more reliable than UDP
    "-i", rtspUrl,
    "-vf", "fps=5,scale=640:360",    // 5fps, resize for YOLO
    "-f", "image2pipe",
    "-vcodec", "mjpeg",
    "-q:v", "5",
    "pipe:1",
  ]);
}
```

### mediasoup WebRTC Setup

```typescript
// webrtc/MediasoupRouter.ts

// One mediasoup Worker process for the whole Node app
// One Router per camera (allows independent codec configs)
// Browser connects as a consumer:
//   1. GET /webrtc/capabilities → router.rtpCapabilities
//   2. POST /webrtc/transport   → createWebRtcTransport()
//   3. POST /webrtc/consume     → transport.consume({ producerId })

// Frame injection: use PlainTransport + ffmpeg RTP output
// OR: use VideoFrame injection via worker.createDirectTransport()
```

### Kafka Producer (frames)

```typescript
// kafka/producer.ts
// cam.frames messages: binary JPEG, key = cameraId
// Partition by cameraId key → same camera always hits same partition
// Python detector consumers in same group get one camera per consumer

await producer.send({
  topic: "cam.frames",
  messages: [{
    key: cameraId,
    value: jpegBuffer,         // raw bytes, no JSON overhead
    headers: {
      cameraId,
      timestamp: Date.now().toString(),
      width: "640",
      height: "360",
    },
  }],
});
```

### Backpressure Queue

```typescript
// streams/FrameQueue.ts
// If Python detector is slow, drop oldest frames rather than OOM

class FrameQueue extends EventEmitter {
  private queue: Buffer[] = [];
  private readonly MAX = 10;

  push(frame: Buffer) {
    if (this.queue.length >= this.MAX) {
      this.queue.shift(); // drop oldest
    }
    this.queue.push(frame);
    this.emit("frame", frame);
  }
}
```

---

## Service 4 — Detector (Python + YOLOv8n ONNX)

### Stack

- Python 3.11
- onnxruntime==1.18.0 (replaces ultralytics+torch — 15MB vs ~2GB)
- confluent-kafka
- opencv-python-headless (also used for NMS via cv2.dnn.NMSBoxes)
- numpy

### File Structure

```
apps/detector/
├── detector.py             # main entrypoint
├── model.py                # YOLO singleton loader
├── kafka_client.py         # consumer + producer setup
├── requirements.txt
└── Dockerfile
```

### Detection Worker

```python
# detector.py — key loop (see apps/detector/detector.py for full impl)
detector = load_model()  # YOLOv8PersonDetector singleton (ONNX session)

while running:
    msg = consumer.poll(timeout=1.0)
    if msg is None or msg.error(): continue

    headers = dict(msg.headers() or [])
    camera_id = headers.get("cameraId", b"unknown").decode()

    arr = np.frombuffer(msg.value(), np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None: continue

    boxes = detector.detect(frame)   # returns [{x,y,width,height,confidence}]
    if not boxes: continue

    event = {
        "eventId": str(uuid.uuid4()),
        "cameraId": camera_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "confidence": max(b["confidence"] for b in boxes),
        "personCount": len(boxes),
        "boundingBoxes": boxes,
        "frameWidth": frame.shape[1],
        "frameHeight": frame.shape[0],
    }
    producer.produce("cam.detected", key=camera_id, value=json.dumps(event).encode())
    producer.poll(0)
```

### model.py — ONNX inference pipeline

```python
# YOLOv8n ONNX output: (1, 84, 8400)
# 84 = 4 box coords (cx,cy,w,h) + 80 COCO class scores
# PERSON_CLASS_IDX = 0
# Postprocess: filter col-4 scores > 0.25 → unpad → unscale → cv2.dnn.NMSBoxes
```

### Model Choice — YOLOv8n ONNX (no PyTorch)

Used `yolov8n.onnx` (pre-exported nano variant) via `onnxruntime`:
- 3.2M parameters, ~6ms inference on CPU
- Sufficient accuracy for person detection (mAP50 ~37 on COCO persons)
- Docker image: ~200MB vs ~3GB with ultralytics+torch
- onnxruntime auto-selects CUDAExecutionProvider if GPU available, falls back to CPU
- Upgrade path: swap `yolov8n.onnx` for `yolov8s.onnx` or `yolov8m.onnx` (one-line change)
- Model downloaded at build time from Ultralytics GitHub releases (~6MB)

---

## Kafka Topics & Message Schemas

| Topic | Key | Value | Producers | Consumers |
|---|---|---|---|---|
| `cam.frames` | `cameraId` | binary JPEG | Node worker | Python detector |
| `cam.detected` | `cameraId` | JSON `DetectionEvent` | Python detector | Bun API |
| `cam.commands` | `cameraId` | JSON `CameraCommand` | Bun API | Node worker |

### Topic Config

```bash
# create-topics.sh
kafka-topics.sh --create --topic cam.frames \
  --partitions 10 \           # one partition per camera = parallelism
  --replication-factor 1 \    # 1 for dev; 3 for prod
  --config retention.ms=60000  # keep 60s of frames max

kafka-topics.sh --create --topic cam.detected \
  --partitions 4 \
  --replication-factor 1

kafka-topics.sh --create --topic cam.commands \
  --partitions 4 \
  --replication-factor 1
```

---

## Database Schema (Postgres)

```sql
-- infra/postgres/init.sql

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  username     TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE refresh_tokens (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cameras (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  rtsp_url     TEXT NOT NULL,
  location     TEXT,
  enabled      BOOLEAN DEFAULT TRUE,
  stream_state TEXT DEFAULT 'idle',   -- mirrors StreamState type
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE alerts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  camera_id       UUID NOT NULL REFERENCES cameras(id) ON DELETE CASCADE,
  event_id        UUID UNIQUE NOT NULL,   -- dedup key from DetectionEvent
  timestamp       TIMESTAMPTZ NOT NULL,
  confidence      NUMERIC(4,3) NOT NULL,
  person_count    INT NOT NULL,
  bounding_boxes  JSONB NOT NULL,
  frame_width     INT,
  frame_height    INT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX alerts_camera_id_idx ON alerts(camera_id);
CREATE INDEX alerts_timestamp_idx ON alerts(timestamp DESC);
CREATE INDEX alerts_event_id_idx  ON alerts(event_id);   -- fast dedup lookup
```

---

## Docker Compose

```yaml
# docker-compose.yml
version: "3.9"

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: skylark
      POSTGRES_PASSWORD: skylark
      POSTGRES_DB: skylark
    volumes:
      - pg_data:/var/lib/postgresql/data
      - ./infra/postgres/init.sql:/docker-entrypoint-initdb.d/init.sql
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U skylark"]
      interval: 5s
      retries: 5

  zookeeper:
    image: confluentinc/cp-zookeeper:7.6.0
    environment:
      ZOOKEEPER_CLIENT_PORT: 2181
    volumes:
      - zk_data:/var/lib/zookeeper

  kafka:
    image: confluentinc/cp-kafka:7.6.0
    depends_on: [zookeeper]
    environment:
      KAFKA_BROKER_ID: 1
      KAFKA_ZOOKEEPER_CONNECT: zookeeper:2181
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:9092
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: "false"
    volumes:
      - kafka_data:/var/lib/kafka
    healthcheck:
      test: ["CMD", "kafka-topics.sh", "--bootstrap-server", "localhost:9092", "--list"]
      interval: 10s
      retries: 10

  kafka-init:
    image: confluentinc/cp-kafka:7.6.0
    depends_on:
      kafka:
        condition: service_healthy
    command: bash /init/create-topics.sh
    volumes:
      - ./infra/kafka:/init

  api:
    build: ./apps/api
    depends_on:
      postgres:
        condition: service_healthy
      kafka:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://skylark:skylark@postgres:5432/skylark
      KAFKA_BROKERS: kafka:9092
      WORKER_URL: http://worker:3001
      JWT_PRIVATE_KEY_PATH: /run/secrets/jwt_private
      JWT_PUBLIC_KEY_PATH: /run/secrets/jwt_public
    ports:
      - "3000:3000"
    secrets: [jwt_private, jwt_public]

  worker:
    build: ./apps/worker
    depends_on:
      kafka:
        condition: service_healthy
    environment:
      KAFKA_BROKERS: kafka:9092
      PORT: 3001
    ports:
      - "3001:3001"
      - "40000-40100:40000-40100/udp"   # mediasoup WebRTC UDP range
    cap_add:
      - SYS_NICE                         # mediasoup needs this

  detector:
    build: ./apps/detector
    depends_on:
      kafka:
        condition: service_healthy
    environment:
      KAFKA_BROKERS: kafka:9092
    # Uncomment for GPU:
    # deploy:
    #   resources:
    #     reservations:
    #       devices:
    #         - capabilities: [gpu]

  frontend:
    build: ./apps/frontend
    ports:
      - "5173:80"
    depends_on: [api, worker]

volumes:
  pg_data:
  zk_data:
  kafka_data:

secrets:
  jwt_private:
    file: ./infra/secrets/jwt_private.pem
  jwt_public:
    file: ./infra/secrets/jwt_public.pem
```

---

## Implementation Order & Milestones

Build in this order — each milestone is independently testable.

### Milestone 1 — Foundation (Day 1)
- [ ] Init monorepo with pnpm workspaces
- [ ] Define `shared-types` package with all event schemas
- [ ] Write `infra/postgres/init.sql`
- [ ] Write `infra/kafka/create-topics.sh`
- [ ] Spin up Postgres + Kafka with `docker compose up postgres kafka kafka-init`
- [ ] Generate JWT keypair: `openssl genrsa -out jwt_private.pem 2048`

### Milestone 2 — API Auth + Camera CRUD (Day 1–2)
- [ ] Bun + Hono app scaffold
- [ ] drizzle-orm schema + migration
- [ ] `POST /auth/signup` and `POST /auth/login` (returns JWT)
- [ ] JWT middleware
- [ ] Camera CRUD endpoints (no worker calls yet, just DB)
- [ ] Integration test: sign up → login → create camera → list cameras

### Milestone 3 — Node Worker RTSP + Kafka (Day 2–3)
- [ ] Express HTTP server in worker
- [ ] `StreamManager` and `StreamSession` scaffolding
- [ ] `RtspIngestor` with ffmpeg (test with a public RTSP stream or mediamtx loop)
- [ ] `FrameQueue` with backpressure
- [ ] Kafka producer: publish frames to `cam.frames`
- [ ] `POST /streams/:id/start` and `POST /streams/:id/stop`
- [ ] Bun API calls worker on camera start/stop
- [ ] Integration test: start camera → see frames in Kafka

### Milestone 4 — Python Detector (Day 3)
- [ ] Kafka consumer on `cam.frames`
- [ ] YOLOv8n inference on each frame
- [ ] Produce `DetectionEvent` to `cam.detected`
- [ ] Integration test: frames in → detections out

### Milestone 5 — Bun Kafka Consumer + WebSocket (Day 3–4)
- [ ] Kafka consumer on `cam.detected` in Bun
- [ ] Save alerts to Postgres with deduplication
- [ ] WebSocket server in Bun
- [ ] Broadcast `DetectionEvent` to subscribed clients
- [ ] Integration test: detection → saved in DB → WS message received

### Milestone 6 — Frontend Core (Day 4–5)
- [ ] Vite + React scaffold with TypeScript
- [ ] Auth pages (login/signup) + protected routes
- [ ] Camera CRUD page
- [ ] WebSocket hook (`useWebSocket.ts`)
- [ ] Dashboard grid with `StreamState` tiles (no video yet, just state)
- [ ] Alert feed per tile from WS

### Milestone 7 — WebRTC Video (Day 5–6)
- [ ] mediasoup setup in Node worker
- [ ] `GET /webrtc/capabilities` and `POST /webrtc/transport` in worker
- [ ] Proxy those routes through Bun API
- [ ] `useWebRTC` hook in React with mediasoup-client
- [ ] `VideoPlayer` component
- [ ] End-to-end test: browser sees live video with detection overlays

### Milestone 8 — Polish & Bonus (Day 6–7)
- [ ] Alert deduplication + rate limiting in Bun
- [ ] FPS + detections-per-minute stats via WebSocket
- [ ] Bounding box overlay on video in React canvas
- [ ] Unit tests (auth, CRUD handlers, deduplication logic)
- [ ] Integration tests (docker-compose based)
- [ ] README (see checklist below)

---

## Tech Decisions & Justifications

**Why Node.js worker instead of Go?**
The team is already writing TypeScript for the frontend and Bun API. Sharing the `shared-types` package across all three TS services eliminates an entire class of schema drift bugs. mediasoup is a production-grade WebRTC SFU with a mature Node.js API. The concurrency tradeoff (goroutines vs Node async) doesn't matter at demo scale.

**Why mediasoup for WebRTC?**
mediasoup is a selective forwarding unit — it doesn't transcode, just forwards RTP packets. This means one mediasoup Worker can serve many viewers of the same stream with minimal CPU overhead. Alternatives like simple-peer are peer-to-peer only and don't scale to multiple viewers.

**Why Kafka instead of direct HTTP for frames?**
The assignment asks for a scalable architecture. Kafka decouples the worker (producer) from the detector (consumer), meaning you can run multiple detector replicas simply by adding them to the same consumer group — Kafka partitions by `cameraId` so each detector gets dedicated cameras. With HTTP you'd need a load balancer and shared state.

**Why YOLOv8n?**
Fastest variant in the YOLOv8 family. Runs at ~6ms/frame on CPU, which is fast enough to keep up with a 5fps detection rate. Person-only detection (`classes=[0]`) further reduces inference time by ~30%. Upgrade path to `yolov8s` or `yolov8m` is a one-line change.

**Why drizzle-orm?**
Fully type-safe with TypeScript, zero code generation step, works natively with Bun. Lighter than Prisma with no Rust binary dependency.

**Why RS256 JWT?**
Asymmetric signing means the worker could verify tokens in the future without storing a shared secret. More operationally correct than HS256 for a multi-service architecture.

---

## Scalability Notes

These are worth mentioning in your README to demonstrate architectural awareness:

**Horizontal worker scaling:** Run multiple Node worker instances. Each instance handles a subset of cameras. Bun API routes start commands to the correct instance (need a camera→worker registry, e.g. in Redis or in Postgres).

**Horizontal detector scaling:** Just run more replicas. Kafka consumer group (`group.id: "detector-group"`) automatically rebalances partitions. Since frames are partitioned by `cameraId`, each replica gets complete streams, not split frames from one camera.

**Kafka frame retention:** `cam.frames` retention is set to 60 seconds. This is intentionally short — frames are not audit data, they're ephemeral. `cam.detected` can be retained longer for replay.

**WebSocket scaling:** If Bun API runs multiple instances, WebSocket connections need a pub/sub layer (Redis pub/sub) so a detection event consumed by instance A can be broadcast to a client connected to instance B. Out of scope for the demo but worth noting.

**Alert deduplication at scale:** The current approach (DB lookup by `event_id`) works but adds a write per detection. A Redis SET with TTL per `cameraId` is faster and avoids DB round-trips.

---

## README Checklist

Your final README must cover all of these (the assignment grades on it):

- [ ] Architecture diagram (copy from this plan)
- [ ] Which detection model and why (YOLOv8n — see above)
- [ ] Exact event format (copy `DetectionEvent` from shared-types)
- [ ] How to run (`docker compose up --build`)
- [ ] How to run tests
- [ ] Design decisions (see section above)
- [ ] Known limitations (single Kafka broker, mediasoup UDP port range, Python CPU-only)
- [ ] Future improvements (Redis for WS fan-out, GPU detector, Kubernetes HPA)
- [ ] Environment variables reference

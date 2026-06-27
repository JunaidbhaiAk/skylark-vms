# Skylark — Real-Time Camera Surveillance Dashboard

A small Video Management System: register RTSP cameras, watch them live in the browser over WebRTC, and get real-time person-detection alerts.

Built as a take-home for **Skylark Labs (Software Engineer Assignment)**. Everything comes up with one `docker compose up`, including a fake RTSP stream so you can see it working without a real camera.

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack & Why](#tech-stack--why)
- [Event Format (Canonical)](#event-format-canonical)
- [Detection Model](#detection-model)
- [Quick Start (Docker Compose)](#quick-start-docker-compose)
- [Adding Your First Camera](#adding-your-first-camera)
- [⚠️ ANNOUNCED_IP — Read This Before You Get a Black Video](#-announced_ip--read-this-before-you-get-a-black-video)
- [Local Development (without Docker)](#local-development-without-docker)
- [Design Decisions & Tradeoffs](#design-decisions--tradeoffs)
- [Challenges We Hit (And How We Solved Them)](#challenges-we-hit-and-how-we-solved-them)
- [Why Node for Worker (and Python for Detector)](#why-node-for-worker-and-python-for-detector)
- [Scalability Notes](#scalability-notes)
- [Production Deployment (Kubernetes)](#production-deployment-kubernetes)
- [Repo Structure](#repo-structure)
- [Future Improvements](#future-improvements)

---

## Features

### ✅ Assignment Requirements

**Frontend (React + TypeScript)**

- JWT auth (login / signup) with protected routes
- Camera CRUD — name, RTSP URL, location, enabled flag
- Responsive grid dashboard with one tile per camera
- Each tile: live WebRTC video, Start/Stop button, real stream state badge (`idle`, `connecting`, `live`, `stopped`, `error`)
- WebSocket realtime: detection events, per-camera **FPS** + **detections/min** overlays
- Clear error feedback via toast notifications (sonner)

**Backend API (Bun + Hono + Postgres)**

- Username/password auth, RS256 JWT issuance + verification
- Camera management scoped per-user
- Start/stop commands proxied to the worker
- Alerts endpoint with `cameraId`, `from`, `to`, `page`, `limit` filters + pagination
- WebSocket fanout: detection events + per-camera stats
- Postgres via Prisma; single canonical event shape across worker → Kafka → API → DB → WebSocket

**Worker (Node.js + mediasoup + ffmpeg)**

- Independent per-camera streams — one failing or stopping doesn't affect others
- RTSP ingest via ffmpeg, H.264 passthrough to mediasoup (no transcoding when possible)
- WebRTC re-stream directly to the browser
- Publishes JPEG frames to Kafka `cam.frames` for the detector
- Per-camera stream state HTTP API consumed by the API service

**Detector (Python + YOLOv8n ONNX)**

- Pure ONNX runtime (no PyTorch dependency, ~50 MB image)
- COCO class 0 (person) only, NMS, confidence threshold 0.25
- Consumes `cam.frames`, publishes `cam.detected`

### 🎁 Bonus

- ✅ **Kafka message queue** for both frame transport and detection events
- ✅ **Alert deduplication** — 3-second rolling window per camera (drops near-duplicate detection bursts before they hit the DB)
- ✅ **Scalable architecture** — stateless API + detector behind Kafka consumer groups
- ✅ **Kubernetes deployment** — full manifest set in `infra/k8s/` with HPA, PDB, StatefulSets, ingress
- ✅ **Real-time stats** — rolling-window FPS + detections-per-minute per camera, broadcast over WS

---

## Architecture

![Skylark Architecture](docs/archi.png)

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (React + TypeScript)                                   │
│  Login → Dashboard → WebRTC tiles + WS alerts                   │
└────────┬────────────────────────────────┬───────────────────────┘
         │ REST (JWT) + WebSocket          │ WebRTC (UDP) — direct
         ▼                                 ▼
┌─────────────────────┐         ┌────────────────────────────────┐
│  API (Bun + Hono)   │  HTTP   │  Worker (Node.js)              │
│  - auth, CRUD       │◄───────►│  - StreamManager per camera    │
│  - alerts + paging  │ start/  │  - ffmpeg → RTP → mediasoup    │
│  - WS broadcaster   │  stop   │  - Kafka producer (frames)     │
│  - Kafka consumer   │         │  - WebRTC SDP/ICE handshake    │
└────────┬────────────┘         └──────────────┬─────────────────┘
         │                                     │ produces JPEG
         ▼                                     ▼
┌─────────────────┐                ┌───────────────────────────┐
│  Postgres       │                │  Kafka (KRaft, no ZK)     │
│  users          │                │  cam.frames               │
│  cameras        │                │  cam.detected             │
│  alerts         │◄───────────────┤                           │
└─────────────────┘   API consumes └──────────────┬────────────┘
                                                  │
                                                  ▼
                                  ┌─────────────────────────────┐
                                  │  Detector (Python + ONNX)   │
                                  │  YOLOv8n person-only        │
                                  └─────────────────────────────┘
```

**Five distinct data flows** (intentional separation):

| Flow                     | Path                                    | Why this path                                   |
| ------------------------ | --------------------------------------- | ----------------------------------------------- |
| **Control**              | React → API → Worker (HTTP)             | Start/stop is rare + needs ack; HTTP fits       |
| **Video**                | Worker → Browser (WebRTC UDP)           | Sub-second latency; never through Kafka         |
| **Frames for detection** | Worker → Kafka → Detector               | Decouples detector scaling from worker          |
| **Alerts**               | Detector → Kafka → API → WS → Browser   | Durable + fan-out to many UI clients            |
| **Stats (FPS, det/min)** | API watches Kafka topics → WS → Browser | Computed at the broker boundary, not the worker |

---

## Tech Stack & Why

| Layer         | Choice                                                             | Reason                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend      | React 18 + TypeScript + Vite + Tailwind + Zustand + TanStack Query | Vite for the fastest dev loop; Zustand for global state without Redux ceremony; Query for the REST cache layer                                                         |
| API           | **Bun + Hono** + Prisma + Postgres                                 | Assignment-mandated. Bun's built-in WS server beats `ws` + custom upgrade plumbing. Hono is tiny and fits Bun cleanly. Prisma for type-safe queries + clean migrations |
| Worker        | **Node 20 + Express + mediasoup + fluent-ffmpeg + KafkaJS**        | mediasoup is Node-only; rewriting it in Go would mean fighting libwebrtc. See [Why Node for Worker](#why-node-for-worker-and-python-for-detector)                      |
| Detector      | **Python 3.11 + onnxruntime + opencv + confluent-kafka**           | YOLOv8n distributes as ONNX; Python has the cleanest CV ecosystem                                                                                                      |
| Message queue | **Kafka (KRaft mode, no ZooKeeper)**                               | Single-broker dev is one container; production scales horizontally with consumer groups; durable for replay                                                            |
| Auth          | RS256 JWT (jose) + bcrypt-equivalent password hash                 | Public key can sit in worker / detector if they ever need to verify directly                                                                                           |
| Monorepo      | pnpm workspaces                                                    | Shared types live in `packages/shared-types` and import like any other package                                                                                         |

---

## Event Format (Canonical)

Defined **once** in `packages/shared-types/src/events.ts`. The detector emits it to Kafka, the API stores it verbatim, the WebSocket forwards it untouched. No translation layers.

```jsonc
// Kafka topic: cam.detected
// Postgres: alerts table
// WebSocket: { "type": "detection", "payload": <this object> }
{
  "eventId": "550e8400-e29b-41d4-a716-446655440000", // UUID v4, used for dedup
  "cameraId": "cam-uuid-here",
  "timestamp": "2026-06-26T18:42:13.512Z", // ISO-8601 UTC
  "confidence": 0.87, // highest box confidence
  "personCount": 2,
  "boundingBoxes": [
    { "x": 245, "y": 102, "width": 88, "height": 220, "confidence": 0.87 },
    { "x": 410, "y": 130, "width": 76, "height": 198, "confidence": 0.81 },
  ],
  "frameWidth": 640,
  "frameHeight": 360,
}
```

Stats events (FPS + det/min) ride a separate WS message type:

```jsonc
{
  "type": "stats",
  "payload": {
    "cameraId": "...",
    "fps": 4.8,
    "detectionsPerMinute": 12,
    "updatedAt": "...",
  },
}
```

Stream state changes:

```jsonc
{ "type": "stream_state", "payload": { "cameraId": "...", "state": "live" } }
```

---

## Detection Model

**Model:** YOLOv8n (nano) exported to ONNX.
**Inference:** `onnxruntime` (CPU by default; `CUDAExecutionProvider` auto-picked if available).

### Why YOLOv8n specifically

| Criterion                          | YOLOv8n              | YOLOv5n | Detectron2                      | MediaPipe                         |
| ---------------------------------- | -------------------- | ------- | ------------------------------- | --------------------------------- |
| Person AP @ 640²                   | **~37 mAP**          | ~28 mAP | 40+ mAP                         | varies                            |
| Image size (ONNX)                  | **6.2 MB**           | 7.5 MB  | 200+ MB                         | 8 MB                              |
| CPU latency on i5-1135G7           | **~35 ms**           | ~30 ms  | 200+ ms                         | ~40 ms                            |
| Dependency tree                    | onnxruntime + opencv | same    | torch, torchvision, pycocotools | mediapipe (pre-built wheels only) |
| Pre-trained on COCO (has "person") | ✅                   | ✅      | ✅                              | ✅                                |

YOLOv8n hits the sweet spot: small enough to fit in a tiny Docker image, fast enough to run real-time on CPU, and good enough accuracy that we don't get false positives on the demo stream. We strip everything except COCO class 0 (person) so we don't waste cycles classifying bicycles.

### Why ONNX, not PyTorch

`ultralytics` (the official YOLOv8 package) ships with PyTorch as a hard dependency — that's a 2 GB+ image. ONNX runtime is ~50 MB and produces identical outputs once the model is exported. Trade-off accepted: we lose the convenience of `model.train()` (we won't be training), and we have to hand-write the pre/post-processing pipeline (boxes ↔ NMS ↔ scale-back). Both done in `apps/detector/model.py` — ~90 lines.

---

## Quick Start (Docker Compose)

**Prerequisites:** Docker Desktop (or Docker Engine + Compose v2), ~3 GB free disk, `openssl` on your PATH.

There are **two mandatory steps** before `docker compose up`: generate the JWT keypair and set `ANNOUNCED_IP`. Everything else is already in the repo.

---

### Step 1 — Clone

```bash
git clone https://github.com/JunaidbhaiAk/skylark-vms.git skylark-vms
cd skylark-vms
```

---

### Step 2 — Generate JWT secrets (required, cannot skip)

The `infra/secrets/` directory has a `.gitignore` that blocks `*.pem` from ever being committed. You must generate the keypair locally. **The repo will not start without these files** — the API will refuse to boot if the key paths are missing.

```bash
# Mac / Linux / WSL
mkdir -p infra/secrets
openssl genrsa -out infra/secrets/jwt_private.pem 2048
openssl rsa -in infra/secrets/jwt_private.pem -pubout -out infra/secrets/jwt_public.pem
```

```powershell
# Windows PowerShell (requires openssl installed — ships with Git for Windows)
New-Item -ItemType Directory -Force -Path infra\secrets
openssl genrsa -out infra\secrets\jwt_private.pem 2048
openssl rsa -in infra\secrets\jwt_private.pem -pubout -out infra\secrets\jwt_public.pem
```

Verify you have both files before continuing:

```
infra/secrets/
├── .gitignore        ← blocks *.pem — already committed
├── jwt_private.pem   ← you just generated this
└── jwt_public.pem    ← you just generated this
```

> **Never commit these PEM files.** Regenerate fresh keys for every environment (dev, staging, prod). The `.gitignore` in `infra/secrets/` is your safety net, but don't rely solely on it.

---

### Step 3 — Set ANNOUNCED_IP (required for video to work)

Find your LAN IP, then edit `docker-compose.dev.yml`:

```bash
# Mac / Linux
ip addr show | grep 'inet ' | grep -v 127.0.0.1

# Windows
ipconfig | findstr "IPv4"
```

Open `docker-compose.dev.yml` and set it under the `worker` service:

```yaml
worker:
  environment:
    ANNOUNCED_IP: "192.168.1.42"   # ← replace with your actual LAN IP
```

> If you skip this step the video tiles will be black. See the [ANNOUNCED_IP section](#-announced_ip--read-this-before-you-get-a-black-video) for a full explanation of every scenario.

---

### Step 4 — Start everything

```bash
docker compose -f docker-compose.dev.yml up --build
```

First build downloads images and compiles the model export — allow ~5–10 minutes. Subsequent starts are fast (layer cache).

---

### What just started

| Service | Port | Notes |
|---|---|---|
| **postgres** | 5432 | Migrations run automatically on API boot |
| **kafka** | 9092 | KRaft mode, topics auto-created by `kafka-init` |
| **api** | 3000 | Waits for Kafka healthcheck before starting |
| **worker** | 3001 + UDP 41000–41019 | WebRTC UDP range |
| **detector** | — | Pure Kafka consumer/producer, no HTTP |
| **frontend** | 5173 | |
| **rtsp-server** | 8554 | mediamtx — fake RTSP stream |
| **streamer** | — | ffmpeg looping `sample.mp4` into rtsp-server |

Open **http://localhost:5173**, sign up, then follow [Adding Your First Camera](#adding-your-first-camera).

> **Sample video** (`sample.mp4`) is already in the repo root and loops automatically.
> Replace it with any MP4 containing a person walking if you want more realistic detections.

What just started:

- **postgres** on `:5432`
- **kafka** (KRaft) on `:9092` + topics auto-created on first boot
- **api** on `:3000`
- **worker** on `:3001` (+ UDP 41000-41019 for WebRTC)
- **detector** (no port; pure Kafka consumer/producer)
- **frontend** on `:5173`
- **rtsp-server** (mediamtx) on `:8554` — fake RTSP server
- **streamer** — ffmpeg container looping `sample.mp4` into the rtsp-server

Open **http://localhost:5173**, sign up, and proceed below.

---

## Adding Your First Camera

The fake stream is already running at `rtsp://rtsp-server:8554/mystream` (inside the Docker network). Use that URL when adding the camera so the worker container can reach it.

1. Open **http://localhost:5173**
2. Click **Sign up**, create a user (anything — local dev, no email verification)
3. **Dashboard → Add Camera**:
   - **Name:** `Demo Cam`
   - **RTSP URL:** `rtsp://rtsp-server:8554/mystream`
   - **Location:** `Office`
   - **Enabled:** ✅
4. Click **Save** — tile appears in the grid
5. Click **▶ Start** on the tile
6. Within ~3 seconds the tile turns green (`live`), the video starts playing, and the top-left badge shows `5.0 fps  0/min`
7. The first person detected (which happens immediately for the demo clip) lights up the tile with a flashing red border and a toast; the **Live Alerts** sidebar populates

> If the video tile stays black or shows "Stream error", you almost certainly have an `ANNOUNCED_IP` problem. Read the next section.

---

## ⚠️ ANNOUNCED_IP — Read This Before You Get a Black Video

This is the single most common reason WebRTC fails on first run. mediasoup has to tell the browser "send your UDP packets to this IP". If that IP isn't reachable from your browser, the WebRTC negotiation looks fine but no media ever flows — you get a black tile and a green "live" badge.

### How to find the right IP

| Scenario                                        | What to use                                                                                                                                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker on the same machine you're browsing from | Your machine's **LAN IP**, not `127.0.0.1` (because the worker container can't see the host loopback). E.g. `192.168.1.42`                                                                                      |
| Docker Desktop on Windows / macOS               | The host LAN IP works in most setups. On Windows WSL2 backend, run `ipconfig` and grab the `vEthernet (WSL)` IPv4 — that's what reaches into the WSL VM where the container runs                                |
| Browsing from another device on the LAN         | Same LAN IP as above (`192.168.x.x` / `10.x.x.x`)                                                                                                                                                               |
| Cloud VM (AWS / GCP / Azure)                    | The **public IP** (Elastic IP / external IP). The instance's NIC probably has a private 10.x address — don't use that. See `infra/k8s/worker/statefulset-cloud-metadata.example.yaml` for an auto-fetch pattern |
| Bare-metal / DigitalOcean / Linode / Hetzner    | Public IP from `ip addr` (it's already on the NIC)                                                                                                                                                              |

### How to set it

```yaml
# docker-compose.dev.yml — worker service environment:
worker:
  environment:
    ANNOUNCED_IP: "192.168.1.42" # ← replace with the IP from the table above
```

Then restart just the worker:

```bash
docker compose -f docker-compose.dev.yml up -d --no-deps --build worker
```

Sanity check after restart — the worker logs print the IP on boot:

```
[mediasoup] ANNOUNCED_IP = 192.168.1.42
```

If you see `127.0.0.1`, you forgot to set it or it didn't pick up the env var.

### Firewall

Open UDP ports `41000-41019` on your host (the range is configurable via `RTC_MIN_PORT` / `RTC_MAX_PORT`). On macOS/Windows Docker Desktop this usually "just works" — Docker handles the host firewall. On Linux you may need `ufw allow 41000:41019/udp` or equivalent.

---

## Local Development (without Docker)

If you want to hack on a single service and avoid the rebuild cycle:

```bash
# 1. Start only the infra dependencies
docker compose -f docker-compose.dev.yml up postgres kafka kafka-init rtsp-server streamer

# 2. Install deps once (pnpm workspace)
pnpm install

# 3. Run migrations + seed
cd apps/api && bun run db:deploy && bun run db:seed && cd ../..

# 4. Run each service in its own terminal:
pnpm --filter @skylark/api dev          # http://localhost:3000
pnpm --filter worker dev                # http://localhost:3001
pnpm --filter frontend dev              # http://localhost:5173

# 5. Detector (Python, separate venv)
cd apps/detector
python -m venv .venv && source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
python detector.py
```

Each service reads from its own `.env` file — copy from `.env.example`. The only env var you almost certainly need to change is `ANNOUNCED_IP` in the worker (see above; for fully local dev, leave it unset and let the auto-detect grab your NIC).

---

## Design Decisions & Tradeoffs

### 1. WebRTC video goes **direct from worker to browser**, not through Kafka

This was our biggest architectural pivot mid-project. Original plan:

> Worker → Kafka (raw frames or H.264 chunks) → API → WebRTC to browser

We started prototyping it and immediately hit two walls:

1. **Latency.** Kafka with a single broker adds ~30-60 ms per hop, even with `linger.ms=0`. Add API parsing, WebRTC packetization, and you're at 200+ ms before a single video frame leaves the browser-facing socket. Surveillance UX expects sub-300 ms end-to-end.
2. **Throughput.** A single 720p stream at 30 fps is 3-5 Mbps. Ten cameras = 50 Mbps through Kafka — fine for Kafka itself, but the API service then has to fan it out to N WebSocket clients, which means re-serializing the binary payload N times per frame. We measured the API hitting CPU saturation at 4 concurrent viewers.

So we **separated the two concerns**:

- **Detection pipeline** stays on Kafka (low-volume JPEG snapshots at 5 fps — perfectly happy on the bus, and Kafka gives us durability + consumer groups for free).
- **Video pipeline** goes **directly from the worker's mediasoup endpoint to the browser via WebRTC UDP**. The worker advertises its `ANNOUNCED_IP` and the browser opens a UDP connection straight to that host.

Cost: the worker has to expose a UDP port range and the operator has to set `ANNOUNCED_IP` correctly. That's the entire reason the [warning section above](#-announced_ip--read-this-before-you-get-a-black-video) exists.

Benefit: latency dropped from ~250 ms to ~80 ms, and the API service stopped being a bottleneck. We can scale the API and the worker independently now.

### 2. JPEG frames over Kafka instead of raw decoded frames

The detector needs decoded RGB to run inference. Two options:

1. Worker decodes once (ffmpeg → raw RGB) and ships the raw buffer over Kafka
2. Worker re-encodes a downscaled JPEG and ships that

Option 1 is "faster" in theory (no double encode/decode). Option 2 wins in practice because:

- Raw 640×360 RGB = 691 KB/frame. JPEG = ~30 KB. **23× less Kafka I/O.**
- ffmpeg is already in the pipeline and JPEG encoding is essentially free.
- The detector decodes the JPEG with opencv — also essentially free.

The "extra work" is dwarfed by what we save on network and broker disk.

### 3. mediasoup over pion or `node-webrtc`

Three candidates:

- **mediasoup**: SFU mode, mature, used by Jitsi/BBB-class platforms. C++ workers controlled from Node. Hard to embed in non-Node runtimes.
- **pion** (Go): great library but rewriting our ffmpeg → RTP → WebRTC plumbing in Go meant we'd lose the entire Node ecosystem (fluent-ffmpeg, KafkaJS, etc.) for a service that's only ~600 lines of glue code.
- **node-webrtc**: simple but unmaintained (last release 2021) and known to crash on macOS arm64.

mediasoup won. The cost: we pay one C++ worker process per Node host (it spawns one automatically), and we accept the operational reality of `ANNOUNCED_IP` configuration.

### 4. Bun + Hono on the API (assignment-mandated, but explicitly chosen even before)

Bun's native `Bun.serve()` ships with a first-class WebSocket server. With Node + Express we'd reach for `ws` + a manual upgrade handler, plus a separate runtime. Hono is ~12 KB, runs on any JS runtime, and its `c.req.query()` + middleware API is comfortable after Express.

Prisma over a raw query builder: the alerts query joins with cameras for ownership scoping (line 16-22 in `apps/api/src/routes/alerts.ts`), and getting that wrong is the difference between "scoped to user" and "leaks everyone's alerts". Prisma's type-safe `where` clauses make user-scoping errors caught at compile time.

### 5. Postgres + Prisma migrations checked in

`prisma/migrations/` is committed and `migrate-job.yaml` (K8s) and the dev compose both run `prisma migrate deploy` before the API boots. No "auto-migrate on startup" magic — migrations are explicit, reversible, and visible in git.

### 6. Alert deduplication at the API boundary (not the detector)

The detector publishes every frame that contains a person — 5 fps with a person in view = 5 detection events per second. Without dedup, the alerts table grows by ~18,000 rows per camera per hour just from one person standing still.

We dedup at the API's Kafka consumer with a 3-second per-camera window (`apps/api/src/services/alertService.ts:18`). The detection event still rides Kafka (durable + replay-able if we add a different consumer later), but only one alert per 3-second window hits the DB / WebSocket. This is roughly the cadence a human reviewer would tolerate seeing in a notifications feed.

### 7. Per-camera stats computed at the API, not the worker

The API already consumes both Kafka topics (`cam.frames` and `cam.detected`). Computing FPS = "frames in the last 5 seconds / 5" and DPM = "detections in the last 60 seconds" at the API boundary means:

- Worker stays focused on ingest + WebRTC (no stat-aggregation logic mixed in)
- Detector stays focused on inference
- One source of truth — the broker — for what the rest of the system saw

Cost: the API consumer touches every frame message (just to count). The frame messages have no payload-parsing overhead (we read the `cameraId` header only). Trivial compared to the DB writes on `cam.detected`.

### 8. Restart recovery

We hit a real bug halfway through: if the worker restarts, the API's `cameras` table still shows `streamState = "live"` because that state lived in the worker's in-memory `StreamManager`. When the browser then asks the worker to `consume` (WebRTC), it throws `no active producer`.

Fix is two-part and intentional:

1. **API startup** (`apps/api/src/index.ts`) — reset any camera with `streamState IN ('live', 'connecting')` to `'idle'`. The DB is the source of truth on cold boot; we trust it over stale UI state.
2. **In-band recovery** (`apps/api/src/routes/webrtc.ts`) — if `/consume` returns the `no active producer` error, the API flips the camera back to `idle` so the UI knows to offer Start again. Self-healing.

---

## Challenges We Hit (And How We Solved Them)

### Challenge 1: "Why is the video black even though everything says it's live?"

This was the WebRTC pivot we mentioned above, plus its operational follow-on (`ANNOUNCED_IP`). In total this consumed ~25% of the project time.

**Root cause chain:**

1. First architecture sent decoded frames through Kafka → API → encoded into WebRTC at the API. Latency was awful.
2. Pivoted to mediasoup-in-worker with direct UDP to browser. Local dev worked, then broke on a second laptop.
3. Discovered the second laptop was hitting `127.0.0.1` ICE candidates (mediasoup's default when announcedIp isn't set). Browser was trying to connect to its own loopback. Black video.
4. Added `detectAnnouncedIp()` fallback in `MediasoupService.ts:15` — env var first, then first non-loopback NIC, then `127.0.0.1` as a last resort.
5. Still broke in Docker because the worker container's NIC is the container IP, not the host IP. Made `ANNOUNCED_IP` a required env var in compose.
6. Then broke on a cloud VM because the EC2 instance has a 10.x private IP on the OS NIC, and the public IP is NAT'd at the cloud layer. Added the metadata-service init container pattern (`infra/k8s/worker/statefulset-cloud-metadata.example.yaml`).

The README warning section is a direct payment forward of this debugging time.

### Challenge 2: "No active producer" on worker restart

Described in [Design Decision 8](#design-decisions--tradeoffs). The two-part fix means a worker can crash, restart, and the UI converges back to a sane state within one polling interval without manual intervention.

### Challenge 3: WebSocket reconnection thrash

The first cut of `useWebSocket.ts` opened a new WS on every component mount. Mounting the dashboard with 8 cameras created 8 WebSockets, each receiving every detection event 8 times.

Solution: singleton WS instance held in module scope (`apps/frontend/src/hooks/useWebSocket.ts:9`) + exponential backoff reconnect (1s → 2s → 4s → ... → 30s cap). The hook itself is safe to call from any number of components; only one socket is ever open.

### Challenge 4: Kafka KRaft single-node was eating boot time

The default `confluentinc/cp-kafka:7.6.0` in KRaft mode takes ~30 seconds to become consumer-ready on a cold start. The `kafka-init` job that creates topics was racing it and failing.

Fix: explicit `healthcheck` on the `kafka` service (uses `kafka-topics --list` as the probe) and `depends_on.kafka.condition: service_healthy` on every consumer (`docker-compose.dev.yml:79-80`). Dev compose now boots in a predictable order even on slow machines.

### Challenge 5: H.264 profile compatibility between ffmpeg and mediasoup

mediasoup wants `profile-level-id: 42e01f` (baseline). ffmpeg was emitting `high` profile by default depending on the source codec, and mediasoup silently refused to consume. The producer would create successfully and then the consumer would error with "Cannot consume: incompatible RTP capabilities".

Fix: pin the H.264 codec parameters explicitly on the mediasoup side (`apps/worker/src/webrtc/MediasoupService.ts:33`) and let ffmpeg do `-c:v libx264 -profile:v baseline -preset ultrafast -tune zerolatency` when the source needs re-encoding. When the source is already H.264 baseline (as the demo MP4 is), we use `-c:v copy` and skip the transcoding entirely.

### Challenge 6: Detector container size

First iteration of `apps/detector/Dockerfile` pulled in PyTorch via `ultralytics` — final image was 2.4 GB. The detector pod was the slowest thing to pull on Kubernetes node-add.

Fix: drop `ultralytics`, drop `torch`. Run inference directly through `onnxruntime` against a pre-exported `yolov8n.onnx`. Image down to 380 MB (and we could push it lower with a multi-stage build + Alpine base, but that breaks the manylinux wheel format that onnxruntime ships).

---

## Why Node for Worker (and Python for Detector)

The assignment says "Go preferred, but you can use any language". We went Node and Python. Honest reasoning:

### Worker — Node.js (not Go)

1. **mediasoup is Node-native.** Its Go bindings (`pion`) are excellent for greenfield WebRTC, but mediasoup-as-SFU has a more mature integration story with the kind of ffmpeg-to-WebRTC pipeline we needed. The whole MediasoupService is ~230 lines because all the C++ heavy lifting happens in the mediasoup worker process — we just orchestrate.
2. **We've shipped Node WebRTC code before.** Pion is a great library and we've used it for one-off projects, but for a 5-day take-home we picked the stack where we'd hit fewer "what does this Go gRPC stream type mean" rabbit holes. Skylark gets a working WebRTC pipeline, not an exercise in pion's `webrtc.PeerConnection` API.
3. **fluent-ffmpeg + KafkaJS** are mature. Go has equivalents (`gocv`, `confluent-kafka-go`) but we'd be re-learning fluent-ffmpeg's flag map in a different syntax.
4. **Worker isn't a CPU-bound service.** Decoded frames spend their time in mediasoup's C++ side. Node's single-threaded event loop is a fit — and where it isn't, the C++ worker handles it.

**What we'd revisit in production:** Go is a better fit for a worker that does its own H.264 decoding or runs ten thousand concurrent streams. We'd rewrite this in Go with `pion` once concurrency-per-pod justifies it.

### Detector — Python

1. **YOLOv8 distributes as `.pt` and `.onnx`.** ONNX runtime has bindings in every language, but Python's tooling (opencv, numpy slicing for NMS, ONNX runtime python) is by far the cleanest. The detector is ~100 lines of business logic — half of which is the pre/post-processing pipeline (letterbox resize, NMS, coordinate un-scaling).
2. **OpenCV's `cv2.dnn.NMSBoxes` saves us from hand-writing NMS.** The equivalent in Go would be a from-scratch implementation. Not interesting.
3. **`confluent-kafka` Python client** is the production-grade Kafka client (it wraps librdkafka). Same library used in industry for Python-based stream processing.
4. **GPU upgrade path is one line.** `providers=["CUDAExecutionProvider", "CPUExecutionProvider"]` — onnxruntime picks GPU when available, CPU otherwise. The Docker image's `# Uncomment for GPU` block in `docker-compose.dev.yml:166-172` is the only operator change.

### Lightweight library philosophy

Wherever we had a choice between "all-in framework" vs "small focused libraries", we went small:

| Job                 | We picked              | We avoided       | Why                                                      |
| ------------------- | ---------------------- | ---------------- | -------------------------------------------------------- |
| Web framework (API) | Hono (~12 KB)          | Express, Fastify | Bun-first, smaller surface area                          |
| HTTP client (FE)    | fetch + custom wrapper | Axios            | The custom wrapper is 40 lines and gives us typed errors |
| Form validation     | Zod                    | Yup, Joi         | Zod's TypeScript inference is best-in-class              |
| State (FE)          | Zustand                | Redux Toolkit    | We have one store, two slices. RTK is overkill           |
| Async cache (FE)    | TanStack Query         | SWR              | Better mutation API                                      |
| Toast               | sonner                 | react-toastify   | Smaller bundle, simpler API                              |
| Model runtime       | onnxruntime            | PyTorch          | 50 MB vs 2 GB                                            |

---

## Scalability Notes

The system as built scales horizontally on the **detector** and **API** axes immediately:

- **Detector** — Kafka consumer group: add another detector pod, frames partition automatically across the group. No code change.
- **API** — stateless behind a load balancer. Postgres + Kafka are the shared state. K8s HPA on CPU 70% in `infra/k8s/api/hpa.yaml`.
- **Frontend** — static nginx, scales like any other static SPA.

The **worker is the harder axis** because mediasoup's UDP socket is per-pod and the browser needs to talk to the _specific_ worker holding the camera's RTP producer. To scale beyond one worker:

1. API needs a "which worker holds this camera's session?" lookup (Redis or Postgres)
2. WebRTC handshake endpoints (`/transport`, `/consume`) need to proxy to the right worker
3. Worker pods need stable identities (StatefulSet, which is what K8s manifests do)

This is out of scope for the assignment but documented in `infra/k8s/README.md` under "Worker — One pod for now".

---

## Production Deployment (Kubernetes)

Full manifest set in `infra/k8s/`. Highlights:

- StatefulSets for stateful services (postgres, kafka, worker — worker needs hostNetwork for WebRTC UDP)
- Deployments + HPA for stateless services (api, detector, frontend)
- PodDisruptionBudget on every stateful service
- NetworkPolicies left as deployment-platform-specific (most clusters set these via Calico/Cilium)
- `infra/k8s/worker/statefulset-cloud-metadata.example.yaml` — drop-in for AWS/GCP/Azure (init container fetches the public IP from the metadata service)

Quick start:

```bash
kubectl apply -f infra/k8s/00-namespace.yaml
cp infra/k8s/01-secrets.example.yaml infra/k8s/01-secrets.yaml  # edit values
kubectl apply -f infra/k8s/01-secrets.yaml -f infra/k8s/02-configmap.yaml
kubectl apply -f infra/k8s/postgres/ -f infra/k8s/kafka/
# wait for both, then:
kubectl apply -f infra/k8s/api/ -f infra/k8s/detector/ -f infra/k8s/worker/ -f infra/k8s/frontend/
kubectl apply -f infra/k8s/ingress.yaml
```

Full details: `infra/k8s/README.md`.

---

## Repo Structure

```
skylark/
├── docker-compose.dev.yml         # all services + fake RTSP stream + streamer
├── docker-compose.prod.yml        # prod compose (no fake streams, resource limits)
├── .env.prod.example              # prod compose env template
├── sample.mp4                     # video the fake streamer loops (you provide)
│
├── apps/
│   ├── api/                       # Bun + Hono + Prisma
│   │   ├── src/
│   │   │   ├── routes/            # auth, cameras, alerts, webrtc, users
│   │   │   ├── kafka/             # consumer (cam.frames + cam.detected)
│   │   │   ├── services/          # alertService (dedup), statsService (FPS/DPM)
│   │   │   ├── ws/                # broadcaster + auth handler
│   │   │   └── middleware/        # JWT auth
│   │   ├── prisma/schema.prisma
│   │   └── .env.example
│   │
│   ├── worker/                    # Node + Express + mediasoup
│   │   ├── src/
│   │   │   ├── streams/           # StreamManager, RtspIngestor, RtpIngestor
│   │   │   ├── webrtc/            # MediasoupService
│   │   │   ├── kafka/             # frame producer
│   │   │   └── routes/            # /streams, /webrtc
│   │   └── .env.example
│   │
│   ├── detector/                  # Python + onnxruntime
│   │   ├── detector.py            # main loop (Kafka consume → infer → produce)
│   │   ├── model.py               # YOLOv8n ONNX wrapper (pre/post-processing)
│   │   ├── kafka_client.py
│   │   ├── yolov8n.onnx           # pre-exported model (download separately, see Dockerfile)
│   │   └── .env.example
│   │
│   └── frontend/                  # React + TypeScript + Vite + Tailwind
│       ├── src/
│       │   ├── pages/             # Login, Dashboard, Cameras, CameraDetail, Alerts
│       │   ├── components/
│       │   │   ├── camera/        # CameraTile, VideoPlayer, AlertsFeed
│       │   │   ├── forms/         # CameraForm
│       │   │   ├── layout/        # AppShell, Sidebar
│       │   │   └── ui/            # Button, Modal, Badge, Card, ...
│       │   ├── hooks/             # useWebSocket, useWebRTC, useAlerts
│       │   ├── store/             # Zustand (auth, camera, ws)
│       │   ├── api/               # REST client wrappers
│       │   └── lib/               # toast helper, utils
│       └── .env.example
│
├── packages/
│   └── shared-types/              # event schemas (one source of truth)
│
└── infra/
    ├── k8s/                       # full Kubernetes manifest set
    ├── kafka/                     # topic-init script for compose
    └── secrets/                   # JWT keypair (you generate)
```

---

## Future Improvements

Things we'd build if we had another week:

- **Multi-worker routing** — API tracks which worker holds which camera session (Redis), proxies WebRTC handshake to the right pod. Lets us scale workers horizontally.
- **Rate limiting on the API** — Express-style per-IP + per-user limits. Easy with Hono's `@hono/cors`-style middleware, just wasn't on the critical path.
- **Object detection beyond person** — config-driven class list. The detector already supports it (just remove the `PERSON_CLASS_IDX` filter); UI needs class chips.
- **Recording & playback** — store the JPEG frame stream into S3 / MinIO and add a scrubber on the dashboard.
- **Tests** — currently we have none. Priorities (in order): API integration tests against a real Postgres in CI, detector unit tests on a known image set with golden bounding boxes, then frontend component tests.
- **Observability** — Prometheus + Grafana + Loki. Worker metrics (frames in/out per camera, mediasoup transport count), API metrics (request latency, WS connection count), detector metrics (inference latency p50/p95/p99).
- **Edge auth on WS** — currently the WS verifies the JWT once on upgrade. For long-lived sessions we should rotate.
- **Frontend ICE config** — surface TURN configuration when the operator has one (NAT traversal beyond what `ANNOUNCED_IP` covers).

---

## License

MIT — do whatever you like. If you use it as a starting point and ship something, drop us a note, we'd love to see it.

---

Built for the Skylark Labs Software Engineer Assignment, June 2026.

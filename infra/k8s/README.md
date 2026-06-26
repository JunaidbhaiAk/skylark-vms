# Skylark — Kubernetes Deployment

Production-grade manifests organized per service. Plain YAML (no Helm/Kustomize)
for transparency. Apply order matters — see "Quickstart" below.

## Architecture in K8s

| Service     | Workload type   | Scaling                                 | Notes |
|-------------|-----------------|-----------------------------------------|-------|
| postgres    | StatefulSet     | Manual (1 replica)                      | **Use managed DB in real prod** (RDS, CloudSQL, etc.) |
| kafka       | StatefulSet     | Manual (1 replica, single broker)       | **Use Strimzi operator or MSK** for real prod |
| api         | Deployment      | HPA (2 → 10, CPU 70%)                   | Stateless, behind ingress |
| detector    | Deployment      | HPA (1 → 5, CPU 60%)                    | Kafka consumer-group rebalances on scale |
| worker      | StatefulSet     | Manual (1 per node, `hostNetwork: true`) | Mediasoup needs node IP for WebRTC UDP; scaling beyond 1 requires API session routing |
| frontend    | Deployment      | HPA (2 → 5, CPU 70%)                    | Static nginx, behind ingress |
| ingress     | Ingress object  | n/a                                     | nginx-ingress recommended; cert-manager for TLS |

## Why each choice

- **Postgres + Kafka as StatefulSet (in-cluster):** included for completeness so
  the manifests apply standalone. Both should be replaced with managed services
  in real prod — running stateful systems in K8s adds operational complexity
  (backups, upgrades, PVC recovery) without business benefit.
- **API/Detector as Deployment + HPA:** truly stateless, horizontal scaling
  works perfectly. Detector scales via Kafka consumer group rebalance.
- **Worker as StatefulSet with `hostNetwork: true`:** mediasoup announces the
  node's public IP via WebRTC ICE. Browser must reach that IP+UDP port
  directly, so the worker pod uses the host's network namespace and a single
  replica per node (pod anti-affinity enforces this). Each node must have a
  reachable public IP.
- **One worker for now:** scaling workers beyond 1 requires the API to track
  which worker holds which stream session. Out of scope for v1.

## ANNOUNCED_IP — critical for WebRTC

mediasoup must tell the browser which IP to send UDP packets to. This MUST
be a publicly reachable IP, NOT a cluster-internal or private one.

| Environment                          | What `status.hostIP` returns | Override needed? |
|--------------------------------------|------------------------------|------------------|
| Bare metal / on-prem                 | Node's real IP               | No |
| DigitalOcean / Linode / Hetzner      | Public IP (on the NIC)       | No |
| AWS EC2 with Elastic IP              | Private IP (10.x.x.x)        | **Yes** |
| GCP GCE with external IP             | Private IP (10.x.x.x)        | **Yes** |
| Azure VM with public IP              | Private IP (10.x.x.x)        | **Yes** |

The default `worker/statefulset.yaml` sets `ANNOUNCED_IP` from
`status.hostIP` via the Downward API. This works for bare metal and
clouds where the public IP is attached to the OS NIC.

**For AWS / GCP / Azure**, replace `worker/statefulset.yaml` with the
`worker/statefulset-cloud-metadata.example.yaml` variant — it runs an init
container that fetches the public IP from the cloud's metadata service
(IMDSv2 for AWS, etc.) and injects it into the worker on startup.

## Prerequisites

- Kubernetes 1.27+
- `nginx-ingress-controller` installed (for HTTP routing)
- `cert-manager` installed (for TLS; optional but recommended)
- A storage class (default `standard` or override in PVC specs)
- For worker: nodes with public IPs (or at least reachable from the internet via UDP)

## Build & push images

Built images must be available to the cluster. Tag and push to your registry:

```bash
docker build -t YOUR_REGISTRY/skylark-api:1.0.0       -f apps/api/Dockerfile      apps/api
docker build -t YOUR_REGISTRY/skylark-worker:1.0.0    -f apps/worker/Dockerfile   .
docker build -t YOUR_REGISTRY/skylark-detector:1.0.0  -f apps/detector/Dockerfile apps/detector
docker build -t YOUR_REGISTRY/skylark-frontend:1.0.0  -f apps/frontend/Dockerfile . \
  --build-arg VITE_API_URL=/api

docker push YOUR_REGISTRY/skylark-api:1.0.0
docker push YOUR_REGISTRY/skylark-worker:1.0.0
docker push YOUR_REGISTRY/skylark-detector:1.0.0
docker push YOUR_REGISTRY/skylark-frontend:1.0.0
```

Then replace `IMAGE_PLACEHOLDER` in each Deployment/StatefulSet with your tag.

## Quickstart

```bash
# 1. Create namespace and config
kubectl apply -f infra/k8s/00-namespace.yaml
kubectl apply -f infra/k8s/02-configmap.yaml

# 2. Create secrets (FROM TEMPLATE — edit values first)
cp infra/k8s/01-secrets.example.yaml infra/k8s/01-secrets.yaml
# Edit 01-secrets.yaml: set strong passwords, paste JWT keypair
kubectl apply -f infra/k8s/01-secrets.yaml

# 3. Bring up data stores first
kubectl apply -f infra/k8s/postgres/
kubectl apply -f infra/k8s/kafka/

# 4. Wait for them to become ready
kubectl -n skylark rollout status statefulset/postgres
kubectl -n skylark rollout status statefulset/kafka
kubectl -n skylark wait --for=condition=complete job/kafka-init --timeout=120s

# 5. Run database migrations (Job)
kubectl apply -f infra/k8s/api/migrate-job.yaml
kubectl -n skylark wait --for=condition=complete job/api-migrate --timeout=120s

# 6. Application workloads
kubectl apply -f infra/k8s/api/
kubectl apply -f infra/k8s/detector/
kubectl apply -f infra/k8s/worker/
kubectl apply -f infra/k8s/frontend/

# 7. Ingress
kubectl apply -f infra/k8s/ingress.yaml
```

## Verify

```bash
kubectl -n skylark get pods
kubectl -n skylark get hpa
kubectl -n skylark get ingress
```

## Scaling

- API / Detector / Frontend: HPA scales automatically. Manual override:
  `kubectl -n skylark scale deployment/api --replicas=5`
- Worker: requires API code changes for multi-worker routing (see "Why each choice").
- Kafka / Postgres: replace with managed services for HA.

## Security hardening (already applied)

- All pods: `runAsNonRoot: true` (where image supports it), `readOnlyRootFilesystem` where possible
- Secrets via K8s `Secret` (use external-secrets or Sealed Secrets in real prod)
- NetworkPolicies: NOT included (add per-namespace lockdown via your platform)
- Resource limits enforced on every workload
- PodDisruptionBudget on stateful workloads to prevent simultaneous evictions

## Trade-offs left for the reader

| Decision needed | Recommended |
|---|---|
| Persistent storage class | `gp3` (AWS), `pd-ssd` (GCP), `managed-csi` (Azure) |
| Managed DB | RDS Postgres (Multi-AZ) |
| Managed Kafka | MSK or Confluent Cloud |
| Image registry | ECR / GCR / GHCR — set in each manifest |
| Ingress controller | nginx-ingress or AWS ALB |
| Secrets management | External Secrets Operator + AWS Secrets Manager |
| Observability | Prometheus + Grafana + Loki (not included) |

import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Play,
  Square,
  Pencil,
  MapPin,
  Clock,
  User,
  Activity,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Copy,
  Check,
} from "lucide-react";
import { getCamera, startCamera, stopCamera } from "@/api/cameras";
import { VideoPlayer } from "@/components/camera/VideoPlayer";
import { StreamStateBadge } from "@/components/camera/StreamStateBadge";
import { CameraForm } from "@/components/forms/CameraForm";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { useCameraAlerts } from "@/hooks/useAlerts";
import { useCameraStore } from "@/store/cameraStore";
import { useWsStore } from "@/store/wsStore";
import {
  formatDate,
  formatConfidence,
  formatRelativeTime,
} from "@/lib/utils";
import { notify } from "@/lib/toast";
import type { StreamState } from "@/types";

const ALERTS_PER_PAGE = 15;

export default function CameraDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<"start" | "stop" | null>(null);
  const [alertsPage, setAlertsPage] = useState(1);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const liveState = useCameraStore((s) => s.streamStates[id!]);
  const stats = useCameraStore((s) => s.stats[id!]);
  const lastDetection = useWsStore((s) => s.lastDetections[id!]);

  const { data: camera, isLoading: cameraLoading, error: cameraError } = useQuery({
    queryKey: ["cameras", id],
    queryFn: () => getCamera(id!),
    enabled: !!id,
    refetchInterval: 15_000,
  });

  const { data: alertsData, isLoading: alertsLoading } = useCameraAlerts(
    id!,
    alertsPage,
    ALERTS_PER_PAGE
  );

  const streamState: StreamState = liveState ?? camera?.streamState ?? "idle";
  const isLive = streamState === "live";
  const canStart =
    streamState === "idle" ||
    streamState === "stopped" ||
    streamState === "error";
  const canStop = streamState === "live" || streamState === "connecting";

  async function handleStart() {
    if (!id) return;
    setActionLoading("start");
    try {
      await startCamera(id);
      queryClient.invalidateQueries({ queryKey: ["cameras", id] });
      notify.success("Starting stream", "Connecting to camera…");
    } catch (err) {
      notify.error(err, "Failed to start stream");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleStop() {
    if (!id) return;
    setActionLoading("stop");
    try {
      await stopCamera(id);
      queryClient.invalidateQueries({ queryKey: ["cameras", id] });
      notify.success("Stream stopped");
    } catch (err) {
      notify.error(err, "Failed to stop stream");
    } finally {
      setActionLoading(null);
    }
  }

  async function copyRtspUrl() {
    if (!camera) return;
    try {
      await navigator.clipboard.writeText(camera.rtspUrl);
      setCopiedUrl(true);
      notify.success("RTSP URL copied");
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch (err) {
      notify.error(err, "Failed to copy URL");
    }
  }

  if (cameraLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner size="lg" label="Loading camera…" />
      </div>
    );
  }

  if (cameraError || !camera) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <AlertTriangle className="h-10 w-10 text-alert" />
        <p className="text-text-primary font-medium">Camera not found</p>
        <Button variant="outline" onClick={() => navigate("/cameras")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Cameras
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Breadcrumb / Back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(-1)}
          className="gap-1.5 text-text-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <span className="text-text-muted">/</span>
        <span className="text-sm text-text-muted">Cameras</span>
        <span className="text-text-muted">/</span>
        <span className="text-sm text-text-primary font-medium truncate">
          {camera.name}
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start gap-4 justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-text-primary">{camera.name}</h1>
            <StreamStateBadge state={streamState} />
          </div>
          {camera.location && (
            <div className="flex items-center gap-1 text-sm text-text-muted">
              <MapPin className="h-4 w-4 shrink-0" />
              {camera.location}
            </div>
          )}
          <div className="flex items-center gap-1 text-xs text-text-muted">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            Added {formatRelativeTime(camera.createdAt)}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {canStart && (
            <Button
              variant="success"
              size="sm"
              onClick={handleStart}
              isLoading={actionLoading === "start"}
              className="gap-1.5"
            >
              <Play className="h-4 w-4" />
              Start Stream
            </Button>
          )}
          {canStop && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleStop}
              isLoading={actionLoading === "stop"}
              className="gap-1.5"
            >
              <Square className="h-4 w-4" />
              Stop Stream
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEditOpen(true)}
            className="gap-1.5"
          >
            <Pencil className="h-4 w-4" />
            Edit
          </Button>
        </div>
      </div>

      {/* Main layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Video + info — left / center */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          {/* Video player */}
          <div className="rounded-xl border border-border overflow-hidden bg-black">
            <div className="relative aspect-video">
              {isLive ? (
                <VideoPlayer
                  cameraId={camera.id}
                  enabled={isLive}
                  className="w-full h-full"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-surface">
                  <div className="h-16 w-16 rounded-2xl bg-background border border-border flex items-center justify-center">
                    <svg
                      className="h-8 w-8 text-text-muted"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M15 10l4.553-2.069A1 1 0 0121 8.806v6.388a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"
                      />
                    </svg>
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-text-primary">
                      Stream {streamState === "error" ? "error" : "offline"}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      {canStart
                        ? 'Click "Start Stream" to begin'
                        : `Status: ${streamState}`}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Camera info cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* RTSP URL */}
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-text-muted mb-1.5 font-medium uppercase tracking-wider">
                RTSP Stream URL
              </p>
              <div className="flex items-start gap-2">
                <p className="font-mono text-xs text-text-primary break-all flex-1">
                  {camera.rtspUrl}
                </p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={copyRtspUrl}
                  title="Copy URL"
                  className="shrink-0 text-text-muted hover:text-primary mt-0.5"
                >
                  {copiedUrl ? (
                    <Check className="h-3.5 w-3.5 text-live" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>

            {/* Live stats */}
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-text-muted mb-2 font-medium uppercase tracking-wider">
                Live Stats
              </p>
              {stats ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-text-muted">FPS</span>
                    <Badge variant="live" className="font-mono text-[10px]">
                      {stats.fps.toFixed(1)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-text-muted">Detections/min</span>
                    <Badge variant="default" className="font-mono text-[10px]">
                      {stats.detectionsPerMinute}
                    </Badge>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-text-muted">No stats available</p>
              )}
            </div>
          </div>

          {/* Last detection */}
          {lastDetection && (
            <div className="rounded-xl border border-live/30 bg-live/5 p-4 flex items-center gap-4">
              <div className="h-10 w-10 rounded-full bg-live/10 border border-live/20 flex items-center justify-center shrink-0">
                <User className="h-5 w-5 text-live" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-text-primary">
                  {lastDetection.personCount} person
                  {lastDetection.personCount !== 1 ? "s" : ""} detected
                </p>
                <p className="text-xs text-text-muted mt-0.5">
                  {formatConfidence(lastDetection.confidence)} confidence •{" "}
                  {lastDetection.boundingBoxes.length} bounding box
                  {lastDetection.boundingBoxes.length !== 1 ? "es" : ""} •{" "}
                  {formatRelativeTime(lastDetection.timestamp)}
                </p>
              </div>
              <Activity className="h-5 w-5 text-live shrink-0 animate-pulse-live" />
            </div>
          )}
        </div>

        {/* Alert history sidebar */}
        <div className="xl:col-span-1">
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-alert" />
                <h3 className="text-sm font-semibold text-text-primary">
                  Alert History
                </h3>
              </div>
              {alertsData && (
                <Badge variant="muted" className="text-[10px]">
                  {alertsData.total} total
                </Badge>
              )}
            </div>

            {alertsLoading ? (
              <div className="flex justify-center py-10">
                <Spinner size="sm" />
              </div>
            ) : !alertsData?.items.length ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2 text-center px-4">
                <User className="h-6 w-6 text-text-muted" />
                <p className="text-xs text-text-muted">No alerts recorded yet</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left text-[10px] font-semibold text-text-muted uppercase tracking-wider px-4 py-2.5">
                          Time
                        </th>
                        <th className="text-center text-[10px] font-semibold text-text-muted uppercase tracking-wider px-2 py-2.5">
                          Persons
                        </th>
                        <th className="text-center text-[10px] font-semibold text-text-muted uppercase tracking-wider px-2 py-2.5">
                          Conf.
                        </th>
                        <th className="text-center text-[10px] font-semibold text-text-muted uppercase tracking-wider px-2 py-2.5">
                          Boxes
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {alertsData.items.map((alert) => (
                        <tr
                          key={alert.id}
                          className="hover:bg-surface/50 transition-colors"
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-text-primary">
                                {formatDate(alert.timestamp).split(" ")[1]}
                              </span>
                              <span className="text-text-muted text-[10px]">
                                {formatDate(alert.timestamp).split(" ")[0]}
                              </span>
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <Badge variant="default" className="text-[10px] px-1.5">
                              {alert.personCount}
                            </Badge>
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <span className="font-mono text-live">
                              {formatConfidence(alert.confidence)}
                            </span>
                          </td>
                          <td className="px-2 py-2.5 text-center text-text-muted">
                            {alert.boundingBoxes.length}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {alertsData.pages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                    <span className="text-xs text-text-muted">
                      Page {alertsData.page} of {alertsData.pages}
                    </span>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setAlertsPage((p) => Math.max(1, p - 1))}
                        disabled={alertsPage === 1}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          setAlertsPage((p) =>
                            Math.min(alertsData.pages, p + 1)
                          )
                        }
                        disabled={alertsPage === alertsData.pages}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Edit modal */}
      <CameraForm
        open={editOpen}
        onClose={() => setEditOpen(false)}
        editCamera={camera}
      />
    </div>
  );
}

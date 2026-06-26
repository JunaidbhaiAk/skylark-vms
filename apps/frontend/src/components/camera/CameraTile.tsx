import { useState, useEffect } from "react";
import {
  Play,
  Square,
  Pencil,
  Trash2,
  MapPin,
  User,
  Loader2,
} from "lucide-react";
import { cn, formatConfidence } from "@/lib/utils";
import { StreamStateBadge } from "./StreamStateBadge";
import { VideoPlayer } from "./VideoPlayer";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useCameraStore } from "@/store/cameraStore";
import { useWsStore } from "@/store/wsStore";
import type { Camera, StreamState } from "@/types";
import { startCamera, stopCamera } from "@/api/cameras";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { notify } from "@/lib/toast";

interface CameraTileProps {
  camera: Camera;
  onEdit: (camera: Camera) => void;
  onDelete: (camera: Camera) => void;
}

export function CameraTile({ camera, onEdit, onDelete }: CameraTileProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [actionLoading, setActionLoading] = useState<"start" | "stop" | null>(null);

  // Prefer live store state over camera's stored state (updated by WS)
  const liveState = useCameraStore((s) => s.streamStates[camera.id]);
  const stats = useCameraStore((s) => s.stats[camera.id]);
  const lastDetection = useWsStore((s) => s.lastDetections[camera.id]);

  // Flash border when a brand-new detection arrives (3s)
  const [alertFlash, setAlertFlash] = useState(false);
  useEffect(() => {
    if (!lastDetection) return;
    setAlertFlash(true);
    const t = setTimeout(() => setAlertFlash(false), 3000);
    return () => clearTimeout(t);
  }, [lastDetection?.timestamp]);

  const streamState: StreamState = liveState ?? camera.streamState;
  const isLive = streamState === "live";
  const isConnecting = streamState === "connecting" || streamState === "stopping";
  const isError = streamState === "error";
  const canStart = streamState === "idle" || streamState === "stopped" || streamState === "error";
  const canStop = streamState === "live" || streamState === "connecting";

  async function handleStart() {
    setActionLoading("start");
    try {
      await startCamera(camera.id);
      queryClient.invalidateQueries({ queryKey: ["cameras"] });
      notify.success(`Starting ${camera.name}`, "Stream connecting…");
    } catch (err) {
      notify.error(err, `Failed to start ${camera.name}`);
    } finally {
      setActionLoading(null);
    }
  }

  async function handleStop() {
    setActionLoading("stop");
    try {
      await stopCamera(camera.id);
      queryClient.invalidateQueries({ queryKey: ["cameras"] });
      notify.success(`Stopped ${camera.name}`);
    } catch (err) {
      notify.error(err, `Failed to stop ${camera.name}`);
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <div
      className={cn(
        "group relative flex flex-col rounded-xl overflow-hidden border bg-card transition-all duration-200",
        "hover:shadow-card-hover cursor-pointer",
        isLive && !alertFlash && "border-live/30 shadow-glow-live",
        isError && "border-alert/30 shadow-glow-alert",
        !isLive && !isError && "border-border hover:border-primary/30 shadow-glow",
        alertFlash && "border-alert shadow-glow-alert animate-pulse"
      )}
      onClick={() => navigate(`/cameras/${camera.id}`)}
    >
      {/* Video / Preview Area */}
      <div className="relative aspect-video bg-black w-full overflow-hidden">
        {isLive ? (
          <VideoPlayer
            cameraId={camera.id}
            enabled={isLive}
            className="w-full h-full"
          />
        ) : isConnecting ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface">
            <Spinner size="md" />
            <p className="text-xs text-text-muted capitalize">{streamState}…</p>
          </div>
        ) : (
          /* Offline overlay with start button */
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface">
            <div className="h-12 w-12 rounded-full bg-background flex items-center justify-center border border-border">
              <svg
                className="h-6 w-6 text-text-muted"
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
            <p className="text-xs text-text-muted">
              {isError ? "Stream error" : "Stream offline"}
            </p>
            {canStart && (
              <Button
                variant="default"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStart();
                }}
                isLoading={actionLoading === "start"}
                className="gap-1.5 text-xs"
              >
                <Play className="h-3 w-3" />
                Start
              </Button>
            )}
          </div>
        )}

        {/* Status badge — top right */}
        <div className="absolute top-2 right-2" onClick={(e) => e.stopPropagation()}>
          <StreamStateBadge state={streamState} />
        </div>

        {/* FPS + detections/min badges — top left when live */}
        {isLive && stats && (
          <div className="absolute top-2 left-2 flex items-center gap-1">
            <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono text-live">
              {stats.fps.toFixed(1)} fps
            </span>
            <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono text-primary">
              {stats.detectionsPerMinute}/min
            </span>
          </div>
        )}

        {/* Detection overlay — bottom */}
        {lastDetection && isLive && (
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent px-3 py-2">
            <div className="flex items-center gap-2">
              <User className="h-3.5 w-3.5 text-live shrink-0" />
              <span className="text-xs text-text-primary font-medium">
                {lastDetection.personCount} person
                {lastDetection.personCount !== 1 ? "s" : ""}
              </span>
              <span className="text-xs text-text-muted">
                {formatConfidence(lastDetection.confidence)} confidence
              </span>
            </div>
          </div>
        )}

        {/* Connecting spinner overlay */}
        {actionLoading && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        )}
      </div>

      {/* Tile Footer */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h3 className="text-sm font-semibold text-text-primary truncate">
            {camera.name}
          </h3>
          {camera.location && (
            <div className="flex items-center gap-1">
              <MapPin className="h-3 w-3 text-text-muted shrink-0" />
              <span className="text-xs text-text-muted truncate">{camera.location}</span>
            </div>
          )}
        </div>

        {/* Controls */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {canStop && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleStop}
              isLoading={actionLoading === "stop"}
              title="Stop stream"
              className="text-text-muted hover:text-alert"
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          )}
          {canStart && !isConnecting && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleStart}
              isLoading={actionLoading === "start"}
              title="Start stream"
              className="text-text-muted hover:text-live"
            >
              <Play className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onEdit(camera)}
            title="Edit camera"
            className="text-text-muted hover:text-primary"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onDelete(camera)}
            title="Delete camera"
            className="text-text-muted hover:text-alert"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

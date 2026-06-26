import { useWebRTC } from "@/hooks/useWebRTC";
import { Spinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

interface VideoPlayerProps {
  cameraId: string;
  enabled: boolean;
  className?: string;
}

export function VideoPlayer({ cameraId, enabled, className }: VideoPlayerProps) {
  const { videoRef, state, error, retry } = useWebRTC(cameraId, enabled);

  return (
    <div className={cn("relative w-full h-full bg-black overflow-hidden", className)}>
      {/* The actual video element — always mounted so ref is stable */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn(
          "w-full h-full object-contain",
          state !== "playing" && "invisible"
        )}
      />

      {/* Loading overlay */}
      {state === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-3">
          <Spinner size="md" />
          <p className="text-xs text-text-muted">Establishing WebRTC connection…</p>
        </div>
      )}

      {/* Error overlay */}
      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-4">
          <div className="flex flex-col items-center gap-2 text-center px-4">
            <AlertTriangle className="h-8 w-8 text-alert" />
            <p className="text-sm font-medium text-text-primary">Stream failed</p>
            <p className="text-xs text-text-muted max-w-[200px]">{error}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={retry}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Idle state */}
      {state === "idle" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60">
          <p className="text-xs text-text-muted">Stream not started</p>
        </div>
      )}
    </div>
  );
}

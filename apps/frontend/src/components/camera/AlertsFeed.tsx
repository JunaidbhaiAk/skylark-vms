import { User, AlertTriangle, Video } from "lucide-react";
import { cn, formatRelativeTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import type { Alert, Camera } from "@/types";

interface AlertsFeedProps {
  alerts: Alert[];
  isLoading: boolean;
  cameras?: Camera[];
  title?: string;
  maxItems?: number;
  className?: string;
}

export function AlertsFeed({
  alerts,
  isLoading,
  cameras = [],
  title = "Recent Detections",
  maxItems = 10,
  className,
}: AlertsFeedProps) {
  const displayed = alerts.slice(0, maxItems);
  const cameraMap = new Map(cameras.map((c) => [c.id, c]));

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-alert" />
            {title}
          </CardTitle>
          {alerts.length > 0 && (
            <Badge variant="muted" className="text-[10px]">
              {alerts.length} total
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-3">
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner size="sm" />
          </div>
        ) : displayed.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
            <User className="h-6 w-6 text-text-muted" />
            <p className="text-xs text-text-muted">No detections yet</p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {displayed.map((alert, idx) => (
              <AlertFeedItem
                key={alert.id}
                alert={alert}
                camera={cameraMap.get(alert.cameraId)}
                isLatest={idx === 0}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface AlertFeedItemProps {
  alert: Alert;
  camera?: Camera;
  isLatest: boolean;
}

function AlertFeedItem({ alert, camera, isLatest }: AlertFeedItemProps) {
  const pct = Math.round(alert.confidence * 100);
  const confColor = pct >= 80 ? "text-alert" : pct >= 60 ? "text-yellow-400" : "text-live";

  return (
    <li
      className={cn(
        "flex items-start gap-3 py-2.5 first:pt-0 last:pb-0",
        isLatest && "animate-slide-in"
      )}
    >
      {/* Icon — pulses for latest */}
      <div
        className={cn(
          "shrink-0 h-9 w-9 rounded-full flex items-center justify-center",
          "bg-alert/10 border border-alert/30",
          isLatest && "animate-pulse"
        )}
      >
        <User className="h-4 w-4 text-alert" />
      </div>

      {/* Content */}
      <div className="flex flex-col gap-1 min-w-0 flex-1">
        {/* Row 1: camera name + confidence pill */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Video className="h-3 w-3 text-primary shrink-0" />
            <span className="text-sm font-semibold text-text-primary truncate">
              {camera?.name ?? "Unknown camera"}
            </span>
          </div>
          <span className={cn("text-xs font-mono font-semibold shrink-0", confColor)}>
            {pct}%
          </span>
        </div>

        {/* Row 2: detection details */}
        <div className="flex items-center gap-1.5 text-xs text-text-muted">
          <span className="text-alert font-medium">
            {alert.personCount} person{alert.personCount !== 1 ? "s" : ""}
          </span>
          <span className="text-border">•</span>
          <span className="whitespace-nowrap">{formatRelativeTime(alert.timestamp)}</span>
        </div>

        {/* Row 3: thin confidence bar (full width, no wrap) */}
        <div className="h-1 w-full rounded-full bg-border/50 overflow-hidden mt-0.5">
          <div
            className={cn(
              "h-full rounded-full",
              pct >= 80 ? "bg-alert" : pct >= 60 ? "bg-yellow-400" : "bg-live"
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </li>
  );
}

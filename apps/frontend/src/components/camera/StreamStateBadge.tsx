import { Badge } from "@/components/ui/Badge";
import type { StreamState } from "@/types";

interface StreamStateBadgeProps {
  state: StreamState;
  className?: string;
}

function getVariant(state: StreamState) {
  switch (state) {
    case "live":
      return "live" as const;
    case "error":
      return "error" as const;
    case "connecting":
    case "stopping":
      return "warning" as const;
    case "idle":
    case "stopped":
    default:
      return "muted" as const;
  }
}

function getLabel(state: StreamState): string {
  const labels: Record<StreamState, string> = {
    idle: "Idle",
    connecting: "Connecting",
    live: "Live",
    stopping: "Stopping",
    stopped: "Stopped",
    error: "Error",
  };
  return labels[state];
}

export function StreamStateBadge({ state, className }: StreamStateBadgeProps) {
  const variant = getVariant(state);
  const isPulsing = state === "live";

  return (
    <Badge
      variant={variant}
      dot
      pulse={isPulsing}
      className={className}
    >
      {getLabel(state)}
    </Badge>
  );
}

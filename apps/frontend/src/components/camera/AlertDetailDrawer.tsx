import { Drawer } from "@/components/ui/Drawer";
import type { Alert } from "@/types";

interface AlertDetailDrawerProps {
  alert: Alert | null;
  onClose: () => void;
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? "bg-alert" : pct >= 60 ? "bg-yellow-500" : "bg-live";
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 h-2 rounded-full bg-border overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-sm font-mono text-text-primary w-10 text-right">{pct}%</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-text-muted uppercase tracking-wider">{label}</span>
      <div className="text-sm text-text-primary">{value}</div>
    </div>
  );
}

export function AlertDetailDrawer({ alert, onClose }: AlertDetailDrawerProps) {
  return (
    <Drawer open={!!alert} onClose={onClose} title="Alert Details">
      {alert && (
        <div className="flex flex-col gap-6">
          {/* Identity */}
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
            <Row label="Event ID" value={<span className="font-mono text-xs break-all text-text-muted">{alert.eventId}</span>} />
            <Row label="Camera ID" value={<span className="font-mono text-xs break-all text-primary">{alert.cameraId}</span>} />
            <Row
              label="Timestamp"
              value={new Date(alert.timestamp).toLocaleString()}
            />
            <Row
              label="Recorded"
              value={new Date(alert.createdAt).toLocaleString()}
            />
          </div>

          {/* Detection */}
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
            <Row
              label="Confidence"
              value={<ConfidenceBar value={alert.confidence} />}
            />
            <Row
              label="Persons Detected"
              value={
                <span className="inline-flex items-center gap-1.5 text-alert font-semibold">
                  {alert.personCount}
                </span>
              }
            />
            <Row
              label="Frame Resolution"
              value={`${alert.frameWidth} × ${alert.frameHeight} px`}
            />
          </div>

          {/* Bounding boxes */}
          {alert.boundingBoxes.length > 0 && (
            <div className="flex flex-col gap-3">
              <span className="text-xs text-text-muted uppercase tracking-wider">
                Bounding Boxes ({alert.boundingBoxes.length})
              </span>
              <div className="rounded-xl border border-border overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-background">
                      {["#", "X", "Y", "W", "H", "Conf"].map((h) => (
                        <th key={h} className="px-3 py-2 text-left text-text-muted font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {alert.boundingBoxes.map((box, i) => (
                      <tr key={i} className="border-b border-border/50 last:border-0 hover:bg-card/50">
                        <td className="px-3 py-2 text-text-muted">{i + 1}</td>
                        <td className="px-3 py-2 font-mono">{box.x.toFixed(1)}</td>
                        <td className="px-3 py-2 font-mono">{box.y.toFixed(1)}</td>
                        <td className="px-3 py-2 font-mono">{box.width.toFixed(1)}</td>
                        <td className="px-3 py-2 font-mono">{box.height.toFixed(1)}</td>
                        <td className="px-3 py-2 font-mono text-live">
                          {Math.round(box.confidence * 100)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

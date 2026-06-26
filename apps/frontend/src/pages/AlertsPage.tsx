import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { getCameras } from "@/api/cameras";
import { useAlerts } from "@/hooks/useAlerts";
import { AlertDetailDrawer } from "@/components/camera/AlertDetailDrawer";
import { Spinner } from "@/components/ui/Spinner";
import type { Alert } from "@/types";

const LIMIT = 20;

function ConfidencePill({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const cls = pct >= 80 ? "text-alert bg-alert/10 border-alert/20" : pct >= 60 ? "text-yellow-400 bg-yellow-400/10 border-yellow-400/20" : "text-live bg-live/10 border-live/20";
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full border text-xs font-mono ${cls}`}>
      {pct}%
    </span>
  );
}

export default function AlertsPage() {
  const [page, setPage] = useState(1);
  const [cameraFilter, setCameraFilter] = useState<string>("");
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  const { data: cameras = [] } = useQuery({
    queryKey: ["cameras"],
    queryFn: getCameras,
    staleTime: 60_000,
  });

  const { data, isLoading } = useAlerts({
    page,
    limit: LIMIT,
    cameraId: cameraFilter || undefined,
  });

  const alerts = data?.items ?? [];
  const totalPages = data?.pages ?? 1;
  const total = data?.total ?? 0;

  function handleFilterChange(value: string) {
    setCameraFilter(value);
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-alert" />
            Alerts
          </h1>
          <p className="text-sm text-text-muted mt-0.5">
            {total} total detection{total !== 1 ? "s" : ""}
          </p>
        </div>

        {/* Camera filter */}
        <select
          value={cameraFilter}
          onChange={(e) => handleFilterChange(e.target.value)}
          className="rounded-lg border border-border bg-card text-sm text-text-primary px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">All Cameras</option>
          {cameras.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border overflow-hidden bg-card">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner />
          </div>
        ) : alerts.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-20 text-text-muted">
            <AlertTriangle className="h-8 w-8 opacity-40" />
            <p className="text-sm">No alerts found</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-background">
                <th className="px-4 py-3 text-left text-xs text-text-muted font-medium uppercase tracking-wider">Camera</th>
                <th className="px-4 py-3 text-left text-xs text-text-muted font-medium uppercase tracking-wider">Time</th>
                <th className="px-4 py-3 text-left text-xs text-text-muted font-medium uppercase tracking-wider">Confidence</th>
                <th className="px-4 py-3 text-left text-xs text-text-muted font-medium uppercase tracking-wider">Persons</th>
                <th className="px-4 py-3 text-left text-xs text-text-muted font-medium uppercase tracking-wider">Boxes</th>
                <th className="px-4 py-3 text-center text-xs text-text-muted font-medium uppercase tracking-wider">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {alerts.map((alert) => {
                const cam = cameras.find((c) => c.id === alert.cameraId);
                return (
                  <tr key={alert.id} className="hover:bg-surface/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="text-text-primary font-medium">
                          {cam?.name ?? "Unknown"}
                        </span>
                        <span className="text-xs text-text-muted font-mono">
                          {alert.cameraId.slice(0, 8)}…
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text-muted whitespace-nowrap">
                      {new Date(alert.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <ConfidencePill value={alert.confidence} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-alert font-semibold">{alert.personCount}</span>
                    </td>
                    <td className="px-4 py-3 text-text-muted">{alert.boundingBoxes.length}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => setSelectedAlert(alert)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                        title="View details"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-text-muted">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm text-text-muted hover:text-text-primary hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm text-text-muted hover:text-text-primary hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Detail drawer */}
      <AlertDetailDrawer alert={selectedAlert} onClose={() => setSelectedAlert(null)} />
    </div>
  );
}

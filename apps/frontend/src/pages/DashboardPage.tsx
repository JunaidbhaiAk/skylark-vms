import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Video, Activity, AlertTriangle, Wifi } from "lucide-react";
import { getCameras, deleteCamera } from "@/api/cameras";
import { CameraGrid } from "@/components/camera/CameraGrid";
import { CameraForm } from "@/components/forms/CameraForm";
import { AlertsFeed } from "@/components/camera/AlertsFeed";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAlerts } from "@/hooks/useAlerts";
import { useCameraStore } from "@/store/cameraStore";
import { useWsStore } from "@/store/wsStore";
import { notify } from "@/lib/toast";
import type { Camera, StreamState } from "@/types";

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  accent?: "blue" | "green" | "red";
}) {
  const accentColors = {
    blue: "text-primary bg-primary/10 border-primary/20",
    green: "text-live bg-live/10 border-live/20",
    red: "text-alert bg-alert/10 border-alert/20",
  };

  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-4">
      <div
        className={`h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 ${
          accent ? accentColors[accent] : "text-text-muted bg-surface border-border"
        }`}
      >
        {icon}
      </div>
      <div>
        <p className="text-xs text-text-muted">{label}</p>
        <p className="text-xl font-bold text-text-primary mt-0.5">{value}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const [cameraFormOpen, setCameraFormOpen] = useState(false);
  const [editCamera, setEditCamera] = useState<Camera | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Camera | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const streamStates = useCameraStore((s) => s.streamStates);
  const wsConnected = useWsStore((s) => s.connected);

  const {
    data: cameras = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["cameras"],
    queryFn: getCameras,
    refetchInterval: 30_000,
  });

  const { data: alertsData, isLoading: alertsLoading } = useAlerts({
    page: 1,
    limit: 3,
  });

  // Merge live states from WS with API states
  const enrichedCameras = cameras.map((c) => ({
    ...c,
    streamState: (streamStates[c.id] ?? c.streamState) as StreamState,
  }));

  const liveCount = enrichedCameras.filter(
    (c) => c.streamState === "live"
  ).length;
  const alertCount = alertsData?.total ?? 0;

  async function handleDelete() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteCamera(deleteTarget.id);
      queryClient.invalidateQueries({ queryKey: ["cameras"] });
      notify.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
    } catch (err) {
      notify.error(err, "Failed to delete camera");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Dashboard</h1>
          <p className="text-sm text-text-muted mt-0.5">
            Real-time surveillance overview
          </p>
        </div>
        <Button
          onClick={() => {
            setEditCamera(null);
            setCameraFormOpen(true);
          }}
          className="gap-2"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add Camera</span>
        </Button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={<Video className="h-5 w-5" />}
          label="Total Cameras"
          value={cameras.length}
          accent="blue"
        />
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          label="Live Streams"
          value={liveCount}
          accent="green"
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          label="Total Alerts"
          value={alertCount}
          accent="red"
        />
        <StatCard
          icon={<Wifi className="h-5 w-5" />}
          label="WS Status"
          value={wsConnected ? "Connected" : "Offline"}
          accent={wsConnected ? "green" : undefined}
        />
      </div>

      {/* Error state */}
      {error && (
        <div className="rounded-lg border border-alert/30 bg-alert/10 px-4 py-3 text-sm text-alert">
          Failed to load cameras: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      )}

      {/* Main grid + alerts sidebar */}
      <div className="flex gap-6">
        {/* Camera grid */}
        <div className="flex-1 min-w-0">
          <CameraGrid
            cameras={enrichedCameras}
            isLoading={isLoading}
            onEdit={(camera) => {
              setEditCamera(camera);
              setCameraFormOpen(true);
            }}
            onDelete={setDeleteTarget}
          />
        </div>

        {/* Alerts sidebar */}
        <div className="hidden xl:flex xl:flex-col w-80 shrink-0 gap-2">
          <AlertsFeed
            alerts={alertsData?.items ?? []}
            isLoading={alertsLoading}
            cameras={cameras}
            title="Recent Detections"
            maxItems={3}
          />
          <Link
            to="/alerts"
            className="text-xs text-primary hover:underline text-center py-1"
          >
            View all alerts →
          </Link>
        </div>
      </div>

      {/* Camera form modal */}
      <CameraForm
        open={cameraFormOpen}
        onClose={() => {
          setCameraFormOpen(false);
          setEditCamera(null);
        }}
        editCamera={editCamera}
      />

      {/* Delete confirmation modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Camera"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? This will permanently remove the camera and all its configuration.`}
        size="sm"
      >
        <div className="flex gap-3 justify-end">
          <Button
            variant="outline"
            onClick={() => setDeleteTarget(null)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            isLoading={isDeleting}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}

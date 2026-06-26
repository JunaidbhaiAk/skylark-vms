import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Play,
  Square,
  Pencil,
  Trash2,
  MapPin,
  Search,
  ExternalLink,
} from "lucide-react";
import { getCameras, startCamera, stopCamera, deleteCamera } from "@/api/cameras";
import { CameraForm } from "@/components/forms/CameraForm";
import { StreamStateBadge } from "@/components/camera/StreamStateBadge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { truncateUrl } from "@/lib/utils";
import { useCameraStore } from "@/store/cameraStore";
import { notify } from "@/lib/toast";
import type { Camera, StreamState } from "@/types";

export default function CamerasPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const streamStates = useCameraStore((s) => s.streamStates);

  const [search, setSearch] = useState("");
  const [cameraFormOpen, setCameraFormOpen] = useState(false);
  const [editCamera, setEditCamera] = useState<Camera | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Camera | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionLoading, setActionLoading] = useState<Record<string, "start" | "stop">>({});

  const { data: cameras = [], isLoading, error } = useQuery({
    queryKey: ["cameras"],
    queryFn: getCameras,
    refetchInterval: 30_000,
  });

  const enriched = cameras.map((c) => ({
    ...c,
    streamState: (streamStates[c.id] ?? c.streamState) as StreamState,
  }));

  const filtered = enriched.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.location?.toLowerCase().includes(q) ||
      c.rtspUrl.toLowerCase().includes(q)
    );
  });

  async function handleStart(camera: Camera, e: React.MouseEvent) {
    e.stopPropagation();
    setActionLoading((prev) => ({ ...prev, [camera.id]: "start" }));
    try {
      await startCamera(camera.id);
      queryClient.invalidateQueries({ queryKey: ["cameras"] });
      notify.success(`Starting ${camera.name}`, "Stream connecting…");
    } catch (err) {
      notify.error(err, `Failed to start ${camera.name}`);
    } finally {
      setActionLoading((prev) => {
        const next = { ...prev };
        delete next[camera.id];
        return next;
      });
    }
  }

  async function handleStop(camera: Camera, e: React.MouseEvent) {
    e.stopPropagation();
    setActionLoading((prev) => ({ ...prev, [camera.id]: "stop" }));
    try {
      await stopCamera(camera.id);
      queryClient.invalidateQueries({ queryKey: ["cameras"] });
      notify.success(`Stopped ${camera.name}`);
    } catch (err) {
      notify.error(err, `Failed to stop ${camera.name}`);
    } finally {
      setActionLoading((prev) => {
        const next = { ...prev };
        delete next[camera.id];
        return next;
      });
    }
  }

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
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Cameras</h1>
          <p className="text-sm text-text-muted mt-0.5">
            {cameras.length} camera{cameras.length !== 1 ? "s" : ""} configured
          </p>
        </div>
        <Button
          onClick={() => {
            setEditCamera(null);
            setCameraFormOpen(true);
          }}
          className="gap-2 shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Camera
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted pointer-events-none" />
        <input
          type="text"
          placeholder="Search cameras…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-9 pl-9 pr-3 rounded-md border border-border bg-surface text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
        />
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-alert/30 bg-alert/10 px-4 py-3 text-sm text-alert">
          Failed to load cameras:{" "}
          {error instanceof Error ? error.message : "Unknown error"}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner size="md" label="Loading cameras…" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
            <p className="text-sm font-medium text-text-primary">
              {search ? "No cameras match your search" : "No cameras configured"}
            </p>
            <p className="text-xs text-text-muted">
              {search
                ? "Try a different search term"
                : "Click \"Add Camera\" to get started"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left text-xs font-semibold text-text-muted uppercase tracking-wider px-4 py-3">
                    Camera
                  </th>
                  <th className="text-left text-xs font-semibold text-text-muted uppercase tracking-wider px-4 py-3 hidden sm:table-cell">
                    Location
                  </th>
                  <th className="text-left text-xs font-semibold text-text-muted uppercase tracking-wider px-4 py-3">
                    Status
                  </th>
                  <th className="text-left text-xs font-semibold text-text-muted uppercase tracking-wider px-4 py-3 hidden lg:table-cell">
                    RTSP URL
                  </th>
                  <th className="text-right text-xs font-semibold text-text-muted uppercase tracking-wider px-4 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((camera) => {
                  const canStart =
                    camera.streamState === "idle" ||
                    camera.streamState === "stopped" ||
                    camera.streamState === "error";
                  const canStop =
                    camera.streamState === "live" ||
                    camera.streamState === "connecting";
                  const loading = actionLoading[camera.id];

                  return (
                    <tr
                      key={camera.id}
                      className="hover:bg-surface/50 transition-colors cursor-pointer"
                      onClick={() => navigate(`/cameras/${camera.id}`)}
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-text-primary">
                            {camera.name}
                          </span>
                          {camera.location && (
                            <span className="text-xs text-text-muted flex items-center gap-1 sm:hidden">
                              <MapPin className="h-3 w-3" />
                              {camera.location}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell">
                        {camera.location ? (
                          <span className="flex items-center gap-1 text-text-muted">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            {camera.location}
                          </span>
                        ) : (
                          <span className="text-text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StreamStateBadge state={camera.streamState} />
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span
                          className="font-mono text-xs text-text-muted"
                          title={camera.rtspUrl}
                        >
                          {truncateUrl(camera.rtspUrl, 50)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className="flex items-center justify-end gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => navigate(`/cameras/${camera.id}`)}
                            title="View details"
                            className="text-text-muted hover:text-primary"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>

                          {canStart && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(e) => handleStart(camera, e)}
                              isLoading={loading === "start"}
                              title="Start stream"
                              className="text-text-muted hover:text-live"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canStop && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(e) => handleStop(camera, e)}
                              isLoading={loading === "stop"}
                              title="Stop stream"
                              className="text-text-muted hover:text-alert"
                            >
                              <Square className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditCamera(camera);
                              setCameraFormOpen(true);
                            }}
                            title="Edit camera"
                            className="text-text-muted hover:text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(camera);
                            }}
                            title="Delete camera"
                            className="text-text-muted hover:text-alert"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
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

      {/* Delete confirmation */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Camera"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? This cannot be undone.`}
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

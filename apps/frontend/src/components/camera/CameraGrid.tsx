import { CameraTile } from "./CameraTile";
import { Spinner } from "@/components/ui/Spinner";
import { Video } from "lucide-react";
import type { Camera } from "@/types";

interface CameraGridProps {
  cameras: Camera[];
  isLoading: boolean;
  onEdit: (camera: Camera) => void;
  onDelete: (camera: Camera) => void;
}

export function CameraGrid({ cameras, isLoading, onEdit, onDelete }: CameraGridProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner size="lg" label="Loading cameras…" />
      </div>
    );
  }

  if (cameras.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-center">
        <div className="h-16 w-16 rounded-2xl bg-surface border border-border flex items-center justify-center">
          <Video className="h-8 w-8 text-text-muted" />
        </div>
        <div>
          <p className="text-base font-semibold text-text-primary">No cameras yet</p>
          <p className="text-sm text-text-muted mt-1">
            Add a camera to start monitoring your feeds
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="grid gap-4"
      style={{
        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 380px), 1fr))",
      }}
    >
      {cameras.map((camera) => (
        <CameraTile
          key={camera.id}
          camera={camera}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { createCamera, updateCamera } from "@/api/cameras";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/toast";
import type { Camera } from "@/types";

interface CameraFormProps {
  open: boolean;
  onClose: () => void;
  editCamera?: Camera | null;
}

interface FormErrors {
  name?: string;
  rtspUrl?: string;
  location?: string;
  general?: string;
}

export function CameraForm({ open, onClose, editCamera }: CameraFormProps) {
  const queryClient = useQueryClient();
  const isEditing = !!editCamera;

  const [form, setForm] = useState({
    name: editCamera?.name ?? "",
    rtspUrl: editCamera?.rtspUrl ?? "",
    location: editCamera?.location ?? "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        name: editCamera?.name ?? "",
        rtspUrl: editCamera?.rtspUrl ?? "",
        location: editCamera?.location ?? "",
      });
      setErrors({});
    }
  }, [open, editCamera]);

  const handleOpenChange = () => {
    setForm({ name: "", rtspUrl: "", location: "" });
    setErrors({});
  };

  function validate(): boolean {
    const newErrors: FormErrors = {};
    if (!form.name.trim()) newErrors.name = "Camera name is required";
    if (!form.rtspUrl.trim()) {
      newErrors.rtspUrl = "RTSP URL is required";
    } else if (
      !form.rtspUrl.startsWith("rtsp://") &&
      !form.rtspUrl.startsWith("rtsps://")
    ) {
      newErrors.rtspUrl = "Must be a valid RTSP URL (rtsp:// or rtsps://)";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});

    try {
      if (isEditing && editCamera) {
        await updateCamera(editCamera.id, {
          name: form.name.trim(),
          rtspUrl: form.rtspUrl.trim(),
          location: form.location.trim() || undefined,
        });
        notify.success(`Updated ${form.name.trim()}`);
      } else {
        await createCamera({
          name: form.name.trim(),
          rtspUrl: form.rtspUrl.trim(),
          location: form.location.trim() || undefined,
        });
        notify.success(`Added ${form.name.trim()}`);
      }
      await queryClient.invalidateQueries({ queryKey: ["cameras"] });
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save camera";
      setErrors({ general: message });
      notify.error(err, isEditing ? "Failed to update camera" : "Failed to add camera");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isLoading) {
          handleOpenChange();
          onClose();
        }
      }}
      title={isEditing ? "Edit Camera" : "Add Camera"}
      description={
        isEditing
          ? "Update the camera configuration."
          : "Connect a new RTSP camera to Skylark."
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {errors.general && (
          <div className="rounded-md bg-alert/10 border border-alert/30 px-3 py-2 text-sm text-alert">
            {errors.general}
          </div>
        )}

        <Input
          label="Camera Name"
          placeholder="e.g. Front Entrance"
          value={form.name}
          onChange={(e) => {
            setForm((f) => ({ ...f, name: e.target.value }));
            if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
          }}
          error={errors.name}
          disabled={isLoading}
          autoFocus
        />

        <Input
          label="RTSP URL"
          placeholder="rtsp://username:password@192.168.1.100:554/stream"
          value={form.rtspUrl}
          onChange={(e) => {
            setForm((f) => ({ ...f, rtspUrl: e.target.value }));
            if (errors.rtspUrl)
              setErrors((prev) => ({ ...prev, rtspUrl: undefined }));
          }}
          error={errors.rtspUrl}
          disabled={isLoading}
          helperText="Include credentials in the URL if required by your camera"
        />

        <Input
          label="Location (optional)"
          placeholder="e.g. Building A, Floor 2"
          value={form.location}
          onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
          disabled={isLoading}
        />

        <div className="flex gap-3 justify-end pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              handleOpenChange();
              onClose();
            }}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button type="submit" isLoading={isLoading}>
            {isEditing ? "Save Changes" : "Add Camera"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

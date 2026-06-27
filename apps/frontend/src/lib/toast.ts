import { toast } from "sonner";

type NotifyType = "success" | "error" | "info" | "warning";

export function notify(message: string, type: NotifyType = "info"): void {
  toast[type](message);
}

import { toast } from "sonner";

function success(message: string, description?: string): void {
  toast.success(message, { description });
}

function error(err: unknown, message: string): void {
  const description = err instanceof Error ? err.message : undefined;
  toast.error(message, { description });
}

export const notify = { success, error };

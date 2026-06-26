import { apiFetch } from "./client";
import type { PaginatedAlerts, AlertsQuery } from "@/types";

export async function getAlerts(query: AlertsQuery = {}): Promise<PaginatedAlerts> {
  const params = new URLSearchParams();
  if (query.cameraId) params.set("cameraId", query.cameraId);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.limit !== undefined) params.set("limit", String(query.limit));

  const qs = params.toString();
  return apiFetch<PaginatedAlerts>(`/alerts${qs ? `?${qs}` : ""}`);
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getAlerts } from "@/api/alerts";
import { useWsStore } from "@/store/wsStore";
import type { AlertsQuery } from "@/types";

export function useAlerts(query: AlertsQuery = {}) {
  const queryClient = useQueryClient();

  // Invalidate alerts cache on new WS detection events
  const lastDetections = useWsStore((s) => s.lastDetections);

  useEffect(() => {
    // When a detection comes in for the subscribed camera, refresh alerts
    const cameraIds = Object.keys(lastDetections);
    if (cameraIds.length === 0) return;

    if (!query.cameraId || cameraIds.includes(query.cameraId)) {
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    }
  }, [lastDetections, query.cameraId, queryClient]);

  return useQuery({
    queryKey: ["alerts", query],
    queryFn: () => getAlerts(query),
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
}

export function useCameraAlerts(cameraId: string, page = 1, limit = 20) {
  return useAlerts({ cameraId, page, limit });
}

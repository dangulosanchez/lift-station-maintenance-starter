import { adminRoutes } from "@pm/services";
import { useEffect } from "react";

export function useRouteUpdates(refresh: () => void, routeId?: string) {
  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") refresh();
    }

    const stream = typeof EventSource === "function" ? new EventSource(adminRoutes.eventsPath) : undefined;
    function refreshProgress(event: MessageEvent<string>) {
      if (!routeId) {
        refresh();
        return;
      }
      try {
        const update: unknown = JSON.parse(event.data);
        if (update && typeof update === "object" && "routeId" in update && update.routeId === routeId) refresh();
      } catch {
        // Ignore a message that does not contain route progress.
      }
    }

    function endSession() {
      stream?.close();
      refresh();
    }

    stream?.addEventListener("open", refresh);
    stream?.addEventListener("route-progress", refreshProgress);
    stream?.addEventListener("session-ended", endSession);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const timer = window.setInterval(refreshWhenVisible, 30000);
    return () => {
      window.clearInterval(timer);
      stream?.removeEventListener("open", refresh);
      stream?.removeEventListener("route-progress", refreshProgress);
      stream?.removeEventListener("session-ended", endSession);
      stream?.close();
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh, routeId]);
}

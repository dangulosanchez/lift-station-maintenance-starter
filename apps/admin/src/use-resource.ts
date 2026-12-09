import type { ApiQuery } from "@pm/services";
import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "./api";
import { useSession } from "./session";

type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "failed"; message: string };

export function useResource<T>(endpoint: string | ApiQuery<T> | null) {
  const path = typeof endpoint === "string" ? endpoint : endpoint?.path ?? null;
  const { api } = useSession();
  const [result, setResult] = useState<{
    path: string;
    requestCount: number;
    resource: Resource<T>;
  }>();
  const [request, setRequest] = useState({ count: 0, background: false });
  const retry = useCallback(() => setRequest(({ count }) => ({ count: count + 1, background: false })), []);
  const refresh = useCallback(() => setRequest(({ count }) => ({ count: count + 1, background: true })), []);

  useEffect(() => {
    if (path === null) return;

    const controller = new AbortController();
    void api<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) {
          setResult({ path, requestCount: request.count, resource: { status: "ready", data } });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult((previous) => {
            if (request.background && previous?.path === path && previous.resource.status === "ready") return previous;
            return { path, requestCount: request.count, resource: { status: "failed", message: errorMessage(error) } };
          });
        }
      },
    );

    return () => controller.abort();
  }, [api, path, request]);

  const resource: Resource<T> = result?.path === path
    && (result.requestCount === request.count || (request.background && result.resource.status === "ready"))
    ? result.resource
    : { status: "loading" };
  return { resource, retry, refresh };
}

import type { ApiMutation } from "@pm/services";
import { useSession } from "./session";

export function useApiMutation() {
  const { api } = useSession();
  return <T>(endpoint: ApiMutation<T>) => api<T>(endpoint.path, {
    method: endpoint.method,
    body: JSON.stringify(endpoint.body),
  });
}

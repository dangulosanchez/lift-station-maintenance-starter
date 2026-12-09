import type { ApiErrorBody } from "@pm/contracts";

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: "same-origin" });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error("Could not reach the maintenance server. Check your connection and try again.");
  }

  if (response.status === 204) return undefined as T;

  const data: unknown = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : undefined;

  if (response.ok && data !== undefined) return data as T;

  const body = data as ApiErrorBody | undefined;
  throw new ApiError(
    response.status,
    body?.error?.code ?? "UNEXPECTED_RESPONSE",
    body?.error?.message ?? "The maintenance server could not complete this request. Try again.",
  );
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

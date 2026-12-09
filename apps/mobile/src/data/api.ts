import type { ApiErrorBody } from '@pm/contracts';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export class ApiUnavailableError extends Error {
  constructor() {
    super('Could not reach the maintenance server. Check your connection and try again.');
  }
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

function apiBase() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (configuredUrl?.startsWith('https://')) return configuredUrl;
  if (__DEV__) {
    if (configuredUrl) return configuredUrl;

    const metroHost = Constants.expoConfig?.hostUri?.replace(/:\d+$/, '');
    const simulatorHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
    const host = !metroHost || ['localhost', '127.0.0.1', '[::1]'].includes(metroHost)
      ? simulatorHost
      : metroHost;

    return `http://${host}:4000/api`;
  }
  throw new Error('Set EXPO_PUBLIC_API_URL to the HTTPS address of your API.');
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = `${apiBase()}${path}`;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, options.timeoutMs ?? 15_000);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'omit',
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as ApiErrorBody | null;
      throw new ApiError(response.status, body?.error?.message ?? 'The server could not complete your request.', body?.error?.code);
    }
    return response.status === 204 ? undefined as T : await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError || options.signal?.aborted) throw error;
    throw new ApiUnavailableError();
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}

export function inspectionImageSource(path: string, token: string) {
  return { uri: `${apiBase()}${path}`, headers: { Authorization: `Bearer ${token}` }, cache: 'reload' as const };
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

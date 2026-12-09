import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from './api';

type Resource<T> =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: T; refreshError?: string };

type Loader<T> = (signal: AbortSignal) => Promise<T>;

export function useResource<T>(load: Loader<T>, { refreshOnFocus = false, keepDataOnRefresh = false } = {}) {
  const [state, setState] = useState<{ load: Loader<T>; value: Resource<T> }>({ load, value: { status: 'loading' } });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const start = useCallback(() => {
    const controller = new AbortController();
    setState((current) => keepDataOnRefresh && current.load === load && current.value.status === 'ready'
      ? current
      : { load, value: { status: 'loading' } });
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ load, value: { status: 'ready', data } });
      },
      (error) => {
        if (controller.signal.aborted) return;
        const message = errorMessage(error);
        const accessLost = error instanceof ApiError && [401, 403, 404].includes(error.status);
        setState((current) => keepDataOnRefresh && !accessLost && current.load === load && current.value.status === 'ready'
          ? { load, value: { ...current.value, refreshError: message } }
          : { load, value: { status: 'error', error: message } });
      },
    );
    return () => controller.abort();
  }, [load, version, keepDataOnRefresh]);

  useEffect(() => {
    if (!refreshOnFocus) return start();
  }, [refreshOnFocus, start]);

  useFocusEffect(useCallback(() => {
    if (refreshOnFocus) return start();
  }, [refreshOnFocus, start]));

  const resource: Resource<T> = state.load === load ? state.value : { status: 'loading' };
  return { resource, reload };
}

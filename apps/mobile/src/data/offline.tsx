import { hasPermission, type Inspection } from '@pm/contracts';
import { fieldRoutes, fieldStations, type ApiQuery } from '@pm/services';
import * as Network from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useSession } from '@/auth/session';
import { ApiError, ApiUnavailableError, errorMessage } from '@/data/api';
import {
  blockUpload, finishUpload, nextUpload, queueVisit, readResponse, readVisits, removeResponse, reopenUpload, retryUpload,
  writeResponse, type LocalVisit,
} from '@/data/offline-store';
import { useResource } from '@/data/use-resource';

type OfflineResponse<T> = T & { fromPhone?: true };

type OfflineState = {
  visits: LocalVisit[];
  lastReceipt: Pick<Inspection, 'id' | 'stationId' | 'routeId'> | undefined;
  online: boolean | undefined;
  syncing: boolean;
  problem: string | undefined;
  enqueue: (item: Parameters<typeof queueVisit>[1]) => void;
  retry: (id?: string) => void;
  edit: (id: string) => void;
  read: <T extends object>(path: string, signal: AbortSignal) => Promise<OfflineResponse<T>>;
};

const Context = createContext<OfflineState | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user, request } = useSession();
  const account = user?.id;
  const canSync = hasPermission(user, 'inspections:write');
  const allowed = useRef(canSync);
  allowed.current = canSync;
  const [visits, setVisits] = useState<LocalVisit[]>([]);
  const [lastReceipt, setLastReceipt] = useState<OfflineState['lastReceipt']>();
  const [online, setOnline] = useState<boolean>();
  const [syncing, setSyncing] = useState(false);
  const [problem, setProblem] = useState<string>();
  const active = useRef(true);
  const connected = useRef<boolean | undefined>(undefined);
  const inFlight = useRef(false);
  const retryReadsAfter = useRef(0);

  const readQueue = useCallback(() => {
    if (!account || !active.current) return;
    try {
      setVisits(readVisits(account));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }, [account]);

  const sync = useCallback((manual = false) => {
    if (!account || inFlight.current || !active.current || (connected.current === false && !manual)) return;
    if (!canSync) return;
    inFlight.current = true;

    void (async () => {
      let upload = nextUpload(account);
      if (!upload) return;
      setProblem(undefined);
      setSyncing(true);
      while (upload && active.current && allowed.current && (connected.current !== false || manual)) {
        try {
          const { inspection } = await request<{ inspection: Inspection }>(upload.path, {
            method: 'POST',
            body: upload.body,
            timeoutMs: upload.body.photos.length ? 60_000 : undefined,
          });
          finishUpload(account, upload.id, inspection);
          retryReadsAfter.current = 0;
          if (active.current) setLastReceipt({ id: inspection.id, stationId: inspection.stationId, routeId: inspection.routeId });
        } catch (error) {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500 &&
              ![401, 408, 429].includes(error.status)) {
            blockUpload(account, upload.id, error.message);
          } else {
            if (active.current && !(error instanceof ApiError && error.status === 401)) {
              retryReadsAfter.current = Date.now() + 15_000;
              setProblem('Uploads will retry when the maintenance server is reachable.');
            }
            break;
          }
        }
        readQueue();
        upload = nextUpload(account);
      }
    })().catch((error) => {
      if (active.current) setProblem(errorMessage(error));
    }).finally(() => {
      inFlight.current = false;
      if (active.current) setSyncing(false);
    });
  }, [account, canSync, readQueue, request]);

  useEffect(() => {
    active.current = true;
    readQueue();
    const observeConnection = ({ isConnected }: Network.NetworkState) => {
      if (!active.current || typeof isConnected !== 'boolean') return;
      if (isConnected && connected.current === false) retryReadsAfter.current = 0;
      connected.current = isConnected;
      setOnline(isConnected);
      if (isConnected && AppState.currentState === 'active') sync();
    };
    void Network.getNetworkStateAsync().then(observeConnection).catch(() => sync());
    const network = Network.addNetworkStateListener(observeConnection);
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    const timer = setInterval(() => { if (AppState.currentState === 'active') sync(); }, 25_000);
    return () => {
      active.current = false;
      network.remove();
      foreground.remove();
      clearInterval(timer);
    };
  }, [readQueue, sync]);

  const read = useCallback(async <T extends object,>(path: string, signal: AbortSignal): Promise<OfflineResponse<T>> => {
    if (!account) throw new ApiError(401, 'Sign in to continue.');
    try {
      if (connected.current === false) throw new ApiUnavailableError();
      if (retryReadsAfter.current > Date.now()) {
        const cached = readResponse<T>(account, path);
        if (cached) return { ...cached, fromPhone: true };
      }
      const response = await request<T>(path, { signal, timeoutMs: 6000 });
      retryReadsAfter.current = 0;
      if (!signal.aborted) {
        try { writeResponse(account, path, response); } catch { /* The online response is still usable. */ }
      }
      return response;
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        try { removeResponse(account, path); } catch { /* Keep the API access error. */ }
      }
      if (!(error instanceof ApiUnavailableError) && !(error instanceof ApiError && error.status >= 500)) throw error;
      retryReadsAfter.current = Date.now() + 15_000;
      const cached = readResponse<T>(account, path);
      if (cached) return { ...cached, fromPhone: true };
      throw new Error('This page has not been saved to your phone. Open it while connected to the maintenance server.');
    }
  }, [account, request]);

  function enqueue(item: Parameters<typeof queueVisit>[1]) {
    if (!account || !canSync) throw new Error('Your account cannot save this visit.');
    queueVisit(account, item);
    readQueue();
    sync();
  }

  function retry(id?: string) {
    if (!account) return;
    if (id) retryUpload(account, id);
    readQueue();
    sync(true);
  }

  function edit(id: string) {
    if (!account) return;
    reopenUpload(account, id);
    readQueue();
  }

  return <Context.Provider value={{ visits, lastReceipt, online, syncing, problem, enqueue, retry, edit, read }}>{children}</Context.Provider>;
}

export function useOffline() {
  const value = useContext(Context);
  if (!value) throw new Error('OfflineProvider is missing.');
  return value;
}

export function useFieldResource<T extends object>(endpoint: string | ApiQuery<T>) {
  const path = typeof endpoint === 'string' ? endpoint : endpoint.path;
  const { read, online, lastReceipt } = useOffline();
  const load = useCallback((signal: AbortSignal) => read<T>(path, signal), [path, read]);
  const result = useResource(load, { refreshOnFocus: true, keepDataOnRefresh: true });
  const previousOnline = useRef(online);
  useEffect(() => {
    if (previousOnline.current === false && online) result.reload();
    previousOnline.current = online;
  }, [online, result.reload]);
  useEffect(() => {
    if (!lastReceipt) return;
    const stationPath = fieldStations.detail(lastReceipt.stationId).path;
    const routePath = lastReceipt.routeId && fieldRoutes.detail(lastReceipt.routeId).path;
    if (path === stationPath || path === fieldStations.visitPath(lastReceipt.stationId) ||
        (routePath && (path === routePath || path === fieldRoutes.list.path))) result.reload();
  }, [lastReceipt, path, result.reload]);
  return result;
}

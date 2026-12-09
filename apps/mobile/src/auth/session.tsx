import type { User } from '@pm/contracts';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api, ApiError, ApiUnavailableError, errorMessage, inspectionImageSource } from '@/data/api';

const SESSION_KEY = 'maintenance-session';
const storageOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

type Credentials = { email: string; password: string };
type SessionResponse = { user: User; expiresAt: string };
type StoredSession = SessionResponse & { token: string };

function localSession(value: string): StoredSession | undefined {
  if (!value.startsWith('{')) return undefined;
  const session = JSON.parse(value) as StoredSession;
  if (!session.user?.id || !session.token || !Number.isFinite(Date.parse(session.expiresAt))) return undefined;
  return session;
}
type RequestOptions = NonNullable<Parameters<typeof api>[1]>;
type Session = {
  user: User | null;
  restoring: boolean;
  restoreError: string | null;
  restore: () => Promise<void>;
  refresh: () => Promise<void>;
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => Promise<void>;
  request: <T>(path: string, options?: Omit<RequestOptions, 'token'>) => Promise<T>;
  photoSource: (path: string) => ReturnType<typeof inspectionImageSource> | undefined;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const token = useRef<string | null>(null);
  const secureWrites = useRef<Promise<void>>(Promise.resolve());
  const refreshInFlight = useRef<{ token: string; promise: Promise<void> } | null>(null);

  const updateSecureStore = useCallback((write: () => Promise<void>) => {
    const result = secureWrites.current.then(write);
    secureWrites.current = result.catch(() => undefined);
    return result;
  }, []);

  const clearSession = useCallback(async (expectedToken: string) => {
    if (token.current !== expectedToken) return;
    token.current = null;
    try {
      await updateSecureStore(() => SecureStore.deleteItemAsync(SESSION_KEY, storageOptions));
    } finally {
      setUser(null);
    }
  }, [updateSecureStore]);

  const restore = useCallback(async () => {
    setRestoring(true);
    setRestoreError(null);
    try {
      const stored = await SecureStore.getItemAsync(SESSION_KEY, storageOptions);
      if (!stored) return;
      const snapshot = localSession(stored);
      // Earlier versions stored the token alone. A successful refresh upgrades that entry.
      const savedToken = snapshot?.token ?? stored;
      token.current = savedToken;
      try {
        const session = await api<SessionResponse>('/auth/mobile/session', { token: savedToken, timeoutMs: snapshot ? 3500 : undefined });
        if (token.current !== savedToken) return;
        await updateSecureStore(() => SecureStore.setItemAsync(
          SESSION_KEY, JSON.stringify({ ...session, token: savedToken }), storageOptions,
        )).catch(() => undefined);
        if (token.current === savedToken) setUser(session.user);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearSession(savedToken).catch(() => undefined);
        } else if (snapshot && Date.parse(snapshot.expiresAt) > Date.now() &&
            (error instanceof ApiUnavailableError || (error instanceof ApiError && error.status >= 500))) {
          if (token.current === savedToken) setUser(snapshot.user);
        } else {
          throw error;
        }
      }
    } catch (error) {
      setRestoreError(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  }, [clearSession, updateSecureStore]);

  const refresh = useCallback(async () => {
    const currentToken = token.current;
    if (!currentToken) return;
    if (refreshInFlight.current?.token === currentToken) return refreshInFlight.current.promise;

    const promise = (async () => {
      try {
        const session = await api<SessionResponse>('/auth/mobile/session', { token: currentToken });
        if (token.current === currentToken) {
          await updateSecureStore(() => SecureStore.setItemAsync(
            SESSION_KEY, JSON.stringify({ ...session, token: currentToken }), storageOptions,
          )).catch(() => undefined);
          if (token.current === currentToken) setUser(session.user);
        }
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        await clearSession(currentToken).catch(() => undefined);
      } finally {
        if (refreshInFlight.current?.token === currentToken) refreshInFlight.current = null;
      }
    })();
    refreshInFlight.current = { token: currentToken, promise };
    return promise;
  }, [clearSession, updateSecureStore]);

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    if (restoring || !user) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [refresh, restoring, user]);

  async function signIn(credentials: Credentials) {
    const session = await api<StoredSession>('/auth/mobile/sign-in', {
      method: 'POST',
      body: credentials,
    });
    try {
      await updateSecureStore(() => SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), storageOptions));
    } catch {
      void api('/auth/mobile/sign-out', { method: 'POST', token: session.token }).catch(() => undefined);
      throw new Error('Could not store your session on this device. Try again.');
    }
    token.current = session.token;
    setUser(session.user);
  }

  async function signOut() {
    const currentToken = token.current;
    if (!currentToken) return;
    try {
      await api('/auth/mobile/sign-out', { method: 'POST', token: currentToken });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    await clearSession(currentToken).catch(() => undefined);
  }

  const request = useCallback(async <T,>(path: string, options?: Omit<RequestOptions, 'token'>) => {
    const currentToken = token.current;
    if (!currentToken) throw new ApiError(401, 'Sign in to continue.');
    try {
      return await api<T>(path, { ...options, token: currentToken });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearSession(currentToken).catch(() => undefined);
      }
      if (error instanceof ApiError && error.status === 403 && token.current === currentToken) {
        void refresh().catch(() => undefined);
      }
      throw error;
    }
  }, [clearSession, refresh]);

  const photoSource = useCallback((path: string) => token.current ? inspectionImageSource(path, token.current) : undefined, []);

  return (
    <SessionContext.Provider value={{ user, restoring, restoreError, restore, refresh, signIn, signOut, request, photoSource }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing.');
  return session;
}

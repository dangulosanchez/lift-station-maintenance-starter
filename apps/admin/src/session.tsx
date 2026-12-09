import { hasPermission } from "@pm/contracts";
import type { User } from "@pm/contracts";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, errorMessage, request } from "./api";

type Session =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "anonymous" }
  | { status: "active"; user: User };

type SessionContextValue = {
  session: Session;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const { user } = await request<{ user: User }>("/auth/admin/session");
      if (current !== generation.current) return;
      setSession(hasPermission(user, "admin:access") ? { status: "active", user } : { status: "anonymous" });
    } catch (error) {
      if (current !== generation.current) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setSession({ status: "anonymous" });
      } else {
        setSession((existing) => existing.status === "active"
          ? existing
          : { status: "unavailable", message: errorMessage(error) });
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);

  useEffect(() => {
    if (session.status !== "active") return;

    const revalidate = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", revalidate);
    return () => document.removeEventListener("visibilitychange", revalidate);
  }, [refresh, session.status]);

  const signIn = useCallback(async (email: string, password: string) => {
    const current = ++generation.current;
    const { user } = await request<{ user: User }>("/auth/admin/sign-in", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });

    if (!hasPermission(user, "admin:access")) {
      throw new Error("Your account does not have access to administration.");
    }
    if (current === generation.current) setSession({ status: "active", user });
  }, []);

  const signOut = useCallback(async () => {
    await request("/auth/admin/sign-out", { method: "POST" });
    generation.current++;
    setSession({ status: "anonymous" });
  }, []);

  const api = useCallback(async <T,>(path: string, options?: RequestInit) => {
    try {
      return await request<T>(path, options);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        void refresh();
      }
      throw error;
    }
  }, [refresh]);

  return <SessionContext.Provider value={{ session, refresh, signIn, signOut, api }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("SessionProvider is required.");
  return context;
}

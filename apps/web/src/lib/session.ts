import { createContext, useEffect, useRef, useState } from "react";
import type { components } from "@judokisa/api-client";
import { browserApi } from "./api";

export interface Session {
  accessToken: string;
  account: components["schemas"]["MyAccount"];
}

export async function readAccount(accessToken: string): Promise<Session> {
  const { data: account } = await browserApi.GET("/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!account) throw new Error("Cannot load account");
  return { account, accessToken };
}

export async function restoreSession() {
  const { data, response } = await browserApi.POST("/auth/refresh");
  if (response.status === 401) return null;
  if (!data) throw new Error("Cannot refresh session");
  return readAccount(data.accessToken);
}

export function useSession(canSignIn: boolean) {
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(canSignIn);
  const revision = useRef(0);

  function signedIn(next: Session | null) {
    revision.current++;
    setSession(next);
    setRestoring(false);
  }

  useEffect(() => {
    if (!canSignIn) return;
    let active = true;
    let refreshing = false;
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      const started = revision.current;
      try {
        const next = await restoreSession();
        if (active && started === revision.current) setSession(next);
      } catch {
        // A transient network failure should not overwrite a newer sign-in.
      } finally {
        refreshing = false;
        if (active) setRestoring(false);
      }
    }
    function resume() {
      void refresh();
    }
    resume();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
    };
  }, [canSignIn]);
  return { session, restoring, signedIn };
}

export const SessionContext = createContext<ReturnType<typeof useSession> | null>(null);

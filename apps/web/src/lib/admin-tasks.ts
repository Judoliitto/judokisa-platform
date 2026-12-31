import { createContext, useCallback, useEffect, useState } from "react";
import type { Location } from "react-router";
import type { operations } from "@judokisa/api-client";
import { browserApi } from "./api";
import { mayAdminister } from "./navigation";
import type { Session } from "./session";

type TaskItems =
  operations["getAdminTasks"]["responses"][200]["content"]["application/json"]["items"];
const EMPTY: TaskItems = [];

export const AdminTasksContext = createContext<{
  enabled: boolean;
  freshItems: TaskItems | null;
  reload: () => void;
}>({
  enabled: false,
  freshItems: null,
  reload: () => {},
});

export function useAdminTasks(session: Session | null, location: Location) {
  const account = session?.account;
  const accountId =
    account?.accountState === "active" && mayAdminister(account.roles) ? account.accountId : null;
  const token = session?.accessToken;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    accountId: string;
    location: Location;
    items: TaskItems;
  }>();
  const reload = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!accountId || !token) return;
    const controller = new AbortController();
    const requestedBy = accountId;
    const authorization = `Bearer ${token}`;
    async function read() {
      const response = await browserApi
        .GET("/admin/tasks", {
          headers: { Authorization: authorization },
          signal: controller.signal,
        })
        .catch(() => undefined);
      if (!controller.signal.aborted) {
        setResult({ accountId: requestedBy, location, items: response?.data?.items ?? EMPTY });
      }
    }
    // Strict Mode can set up and clean up this effect before the browser needs the first read.
    queueMicrotask(() => {
      if (!controller.signal.aborted) void read();
    });
    return () => {
      controller.abort();
    };
  }, [accountId, token, location, revision]);

  useEffect(() => {
    if (!accountId) return;
    const onVisible = () => {
      if (!document.hidden) reload();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [accountId, reload]);

  const current = result?.accountId === accountId ? result : undefined;
  return {
    enabled: accountId !== null,
    items: current?.items ?? EMPTY,
    freshItems: current?.location === location ? current.items : null,
    reload,
  };
}

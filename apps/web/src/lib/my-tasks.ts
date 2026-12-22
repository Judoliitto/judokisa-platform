// The signed-in person's upcoming competitions as staff, for "Tehtävät" in Valikko and the
// account menu, and for Omat. The API answers 404 to someone who manages none (Q101).
import { createContext, useEffect, useState } from "react";
import { browserApi } from "./api";
import type { useAuthorized } from "./authorized";
import {
  DETAIL_REQUESTS,
  competitionDetails,
  type CompetitionDetails,
} from "./competition-details";
import type { ManagedSummary } from "./manage";
import type { Session } from "./session";

export type StaffCompetition = CompetitionDetails & { summary: ManagedSummary };

export type MyTasks =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "none" }
  /** The user manages some competition; `items` are those where they have a role. */
  | { state: "ready"; items: StaffCompetition[] };

export const MyTasksContext = createContext<MyTasks>({ state: "loading" });

/**
 * How many upcoming competitions are looked through, one page: an Administrator manages every
 * one, and each costs a request for its staff.
 */
const LIMIT = 20;

/** `revision` reads the list again when it changes. */
export function useMyTasks(session: Session | null, revision: string): MyTasks {
  const [found, setFound] = useState<{ accountId: string; tasks: MyTasks } | null>(null);
  const accountId = session?.account.accountId;
  const token = session?.accessToken;
  const active = session?.account.accountState === "active";

  useEffect(() => {
    if (!accountId || !token || !active) return;
    let current = true;
    const headers = { Authorization: `Bearer ${token}` };
    // A refused token is left alone: the session is restored and this runs again.
    const call: ReturnType<typeof useAuthorized> = (request) => request(headers);
    const done = (tasks: MyTasks) => {
      if (current) setFound({ accountId, tasks });
    };
    // Without an answer, what was read before stays.
    const failed = () => {
      if (!current) return;
      setFound((before) =>
        before?.accountId === accountId ? before : { accountId, tasks: { state: "failed" } },
      );
    };

    async function read() {
      const { data, response } = await browserApi.GET("/manage/competitions", {
        headers,
        params: { query: { when: "upcoming", limit: LIMIT } },
      });
      if (response.status === 404) {
        done({ state: "none" });
        return;
      }
      if (!data) {
        if (response.status !== 401) failed();
        return;
      }
      const waiting = data.items.map((summary, index) => ({ summary, index }));
      const items: (StaffCompetition | undefined)[] = [];
      async function worker() {
        for (let next = waiting.shift(); next; next = waiting.shift()) {
          const details = await competitionDetails(call, next.summary, accountId ?? "");
          items[next.index] = { summary: next.summary, ...details };
        }
      }
      await Promise.all(Array.from({ length: DETAIL_REQUESTS }, worker));
      done({
        state: "ready",
        items: items.filter(
          (item) => item !== undefined && item.roles.length > 0,
        ) as StaffCompetition[],
      });
    }
    read().catch(failed);
    return () => {
      current = false;
    };
  }, [accountId, token, active, revision]);

  return found && found.accountId === accountId ? found.tasks : { state: "loading" };
}

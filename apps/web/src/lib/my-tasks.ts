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

export type MyTasks = {
  /**
   * The user manages some competition, so the links to their competitions show. Known from the
   * list alone: it holds also while the per-competition details load or when they fail.
   */
  manages: boolean;
} & (
  | { state: "loading" }
  | { state: "failed" }
  | { state: "none" }
  /** `items` are the competitions where the user has a role. */
  | { state: "ready"; items: StaffCompetition[] }
);

const LOADING: MyTasks = { state: "loading", manages: false };

export const MyTasksContext = createContext<MyTasks>(LOADING);

/** The largest page the API gives (api/conventions.md §8). */
const PAGE_SIZE = 200;

/** The list is read again each time the user arrives where `showing` is true. */
export function useMyTasks(session: Session | null, showing: boolean): MyTasks {
  const [visits, setVisits] = useState({ showing, arrivals: 0 });
  if (visits.showing !== showing) {
    setVisits({ showing, arrivals: visits.arrivals + (showing ? 1 : 0) });
  }
  const { arrivals } = visits;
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
    /** Replaces the state unless `keep` says that what was read before stays. */
    const replace = (keep: (before: MyTasks) => boolean, next: (manages: boolean) => MyTasks) => {
      if (!current) return;
      setFound((before) => {
        const tasks = before?.accountId === accountId ? before.tasks : undefined;
        return tasks && keep(tasks) ? before : { accountId, tasks: next(tasks?.manages ?? false) };
      });
    };
    // Without an answer, what was read before stays.
    const failed = () => {
      replace(
        (before) => before.state === "ready" || before.state === "none",
        (manages) => ({ state: "failed", manages }),
      );
    };

    async function read() {
      // Only the person's own staff competitions, every page of them: a global role that manages
      // every competition adds none here (Q115).
      const summaries: ManagedSummary[] = [];
      let cursor: string | undefined;
      do {
        const { data, response } = await browserApi.GET("/manage/competitions", {
          headers,
          params: {
            query: {
              when: "upcoming",
              staff: "me",
              limit: PAGE_SIZE,
              ...(cursor ? { cursor } : {}),
            },
          },
        });
        if (response.status === 404) {
          done({ state: "none", manages: false });
          return;
        }
        if (!data) {
          if (response.status !== 401) failed();
          return;
        }
        summaries.push(...data.items);
        cursor = data.nextCursor ?? undefined;
      } while (cursor);
      replace(
        (before) => before.state === "ready",
        () => ({ state: "loading", manages: true }),
      );
      const waiting = summaries.map((summary, index) => ({ summary, index }));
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
        manages: true,
        items: items.filter(
          (item) => item !== undefined && item.roles.length > 0,
        ) as StaffCompetition[],
      });
    }
    read().catch(failed);
    return () => {
      current = false;
    };
  }, [accountId, token, active, arrivals]);

  return found && found.accountId === accountId ? found.tasks : LOADING;
}

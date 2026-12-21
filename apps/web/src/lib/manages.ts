import { useEffect, useState } from "react";
import { browserApi } from "./api";
import type { Session } from "./session";

/**
 * Whether the signed-in user manages any competition, for the "My competitions" link. The API
 * answers 404 to someone who manages none (Q101).
 */
export function useManagesCompetitions(session: Session | null) {
  const [manager, setManager] = useState<string | null>(null);
  const accountId = session?.account.accountId;
  const token = session?.accessToken;
  const active = session?.account.accountState === "active";
  useEffect(() => {
    if (!accountId || !token || !active) return;
    let current = true;
    browserApi
      .GET("/manage/competitions", {
        headers: { Authorization: `Bearer ${token}` },
        params: { query: { limit: 1 } },
      })
      .then(({ response }) => {
        if (current && response.status !== 401) setManager(response.ok ? accountId : null);
      })
      .catch(() => {
        // Without an answer the link stays as it was.
      });
    return () => {
      current = false;
    };
  }, [accountId, token, active]);
  return Boolean(accountId) && manager === accountId;
}

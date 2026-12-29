import { useCallback, useContext } from "react";
import { SessionContext, readAccount } from "./session";

/** Reads one's own account again after changing it, so that the header and Omat follow. */
export function useRefreshSession() {
  const context = useContext(SessionContext);
  return useCallback(async () => {
    const session = context?.session;
    if (!session) return;
    try {
      context.signedIn(await readAccount(session.accessToken));
    } catch {
      // The next restore of the session reads it.
    }
  }, [context]);
}

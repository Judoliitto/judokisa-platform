// Calls to the API as the signed-in user, for the management pages. They run in the browser:
// the access token is held in memory only (identity-accounts.md, ADR-0004).
import { useCallback, useContext, useEffect, useRef } from "react";
import { SessionContext, restoreSession } from "./session";

export type AuthHeaders = { Authorization: string };

/**
 * `call(request)` sends the request with the user's access token and, when that has expired,
 * once more with a fresh one.
 */
export function useAuthorized() {
  const context = useContext(SessionContext);
  const session = useRef(context);
  useEffect(() => {
    session.current = context;
  });
  return useCallback(
    async <T extends { response: Response }>(
      request: (headers: AuthHeaders) => Promise<T>,
    ): Promise<T> => {
      const token = session.current?.session?.accessToken ?? "";
      const first = await request({ Authorization: `Bearer ${token}` });
      if (first.response.status !== 401) return first;
      const next = await restoreSession();
      session.current?.signedIn(next);
      if (!next) return first;
      return request({ Authorization: `Bearer ${next.accessToken}` });
    },
    [],
  );
}

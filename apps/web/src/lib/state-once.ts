// What one page hands to the next in the browser history, to be used once: the focus after
// sign-in, "saved", a child just added.
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

/** The history entries whose state has been used: the router still holds it in its location. */
const used = new Set<string>();

/**
 * The state this page was opened with. It is then taken out of the history entry, so that a
 * reload or a later Back doesn't use it again.
 *
 * The entry is changed directly and not with `navigate`: that would be a navigation of its own,
 * and would cancel one the user had started by pressing a link before this page was drawn (#876).
 */
export function useStateOnce(): unknown {
  const { key, state } = useLocation() as { key: string; state: unknown };
  const [carried] = useState(() => (used.has(key) ? null : state));
  useEffect(() => {
    if (state === null) return;
    used.add(key);
    // `key` and `usr` are how React Router keeps an entry's key and state. The user may already
    // be on another entry, whose state isn't this page's.
    const entry = window.history.state as { key?: string } | null;
    if (entry?.key === key) window.history.replaceState({ ...entry, usr: null }, "");
  }, [key, state]);
  return carried;
}

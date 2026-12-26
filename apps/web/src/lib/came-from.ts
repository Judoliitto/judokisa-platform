// Back from a page that several lists lead to, such as a competitor's (design-system.md
// BR-UI-014): the list it was opened from is kept for that history entry, so that Back leads to
// it, and a list remembers what the reader chose on it.
import { useLocation } from "react-router";

/** The list a page was opened from. */
export interface Origin {
  href: string;
  /** The list's name, as the Back link says it. */
  name: string;
  /** The list's `useViewKey`, which Back hands back to it. */
  viewKey: string;
}

const PREFIX = "judokisa.from:";

/** Only an address of this site: never a full or a protocol-relative one. */
const isOwnAddress = (href: string) => /^\/(?![/\\])/.test(href);

/** Kept in the tab's session storage, so that a reload keeps it. It may not be available. */
export function saveOrigin(historyKey: string, origin: Origin): void {
  try {
    window.sessionStorage.setItem(PREFIX + historyKey, JSON.stringify(origin));
  } catch {
    // Back then leads where it does when the page is opened directly.
  }
}

export function readOrigin(historyKey: string): Origin | null {
  try {
    const kept = JSON.parse(
      window.sessionStorage.getItem(PREFIX + historyKey) ?? "null",
    ) as unknown;
    const { href, name, viewKey } = (kept ?? {}) as Partial<Record<keyof Origin, unknown>>;
    if (typeof href !== "string" || !isOwnAddress(href)) return null;
    if (typeof name !== "string" || typeof viewKey !== "string") return null;
    return { href, name, viewKey };
  } catch {
    return null;
  }
}

/**
 * The key under which a page remembers what the reader chose on it: the history entry's, or,
 * when Back led here, that of the entry it led back to.
 */
export function useViewKey(): string {
  const location = useLocation();
  const given = (location.state as { viewKey?: unknown } | null)?.viewKey;
  return typeof given === "string" ? given : location.key;
}

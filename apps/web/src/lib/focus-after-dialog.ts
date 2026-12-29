import { useEffect, useRef } from "react";

/**
 * Moves the focus when the section's dialog closes. React Aria gives it back to the button that
 * opened the dialog, but not reliably when the page changes in the same moment, and that button
 * may be gone or disabled.
 */
export function useFocusAfterDialog<T>(asked: T | null, find: (asked: T) => HTMLElement | null) {
  const earlier = useRef(asked);
  useEffect(() => {
    if (asked === null && earlier.current !== null) find(earlier.current)?.focus();
    earlier.current = asked;
  });
}

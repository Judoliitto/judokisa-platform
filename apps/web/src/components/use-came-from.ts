import { useLayoutEffect, useRef, useState } from "react";
import { NavigationType, useLocation, useNavigationType } from "react-router";
import { readOrigin, saveOrigin, useViewKey, type Origin } from "../lib/came-from";

/**
 * The list the current page was opened from, on a page that returns to one; `list` is the current
 * page as a list, when it is one. Null until the browser has read it, and for a page opened in any
 * other way: from the search, by its address, or in a new tab.
 */
export function useCameFrom(
  list: Omit<Origin, "viewKey"> | null,
  returnsToList: boolean,
): Origin | null {
  const { key } = useLocation();
  const viewKey = useViewKey();
  const navigationType = useNavigationType();
  const previous = useRef<{ key: string; list: Origin | null }>(null);
  const [from, setFrom] = useState<Origin | null>(null);

  // Layout effects, so that Back never shows the other address first. In this order: the first
  // reads what the second wrote on the page before.
  useLayoutEffect(() => {
    const before = previous.current;
    if (
      returnsToList &&
      navigationType === NavigationType.Push &&
      before &&
      before.key !== key &&
      before.list
    ) {
      saveOrigin(key, before.list);
    }
    setFrom(returnsToList ? readOrigin(key) : null);
  }, [key, returnsToList, navigationType]);

  useLayoutEffect(() => {
    previous.current = { key, list: list && { ...list, viewKey } };
  });

  return returnsToList ? from : null;
}

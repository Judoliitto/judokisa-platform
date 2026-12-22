// A task that shows its own action bar takes the bottom bar's place (design-system.md §5.3,
// BR-UI-011). Most such pages say so in their `handle`; this is for a page where it depends on
// what the page shows, e.g. the registration tab: the form has a bar, signing in does not.
import { createContext, useContext, useEffect } from "react";

export const TaskBarContext = createContext<(shown: boolean) => void>(() => undefined);

/** Hides the bottom bar while the calling component is on the page. */
export function useTaskActionBar() {
  const show = useContext(TaskBarContext);
  useEffect(() => {
    show(true);
    return () => {
      show(false);
    };
  }, [show]);
}

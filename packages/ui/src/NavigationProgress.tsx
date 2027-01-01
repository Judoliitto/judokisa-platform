import { useEffect, useState } from "react";

export interface NavigationProgressProps {
  /** Whether the next page is on its way. */
  isPending: boolean;
  /** What is loading, for screen readers, e.g. "Ladataan sivua". */
  label: string;
}

/** A page that arrives sooner than this is not announced: the new page speaks for itself. */
const ANNOUNCE_AFTER_MS = 500;

/**
 * The sign that the next page is on its way (design-system.md §5): a thin bar along the top of
 * the window, over the page, so nothing moves. Screen readers hear of it only when the wait is
 * long enough to notice. The moving part stands still for who prefers reduced motion.
 */
export function NavigationProgress({ isPending, label }: NavigationProgressProps) {
  const [isAnnounced, setAnnounced] = useState(false);

  useEffect(() => {
    if (!isPending) return;
    const timer = setTimeout(() => {
      setAnnounced(true);
    }, ANNOUNCE_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setAnnounced(false);
    };
  }, [isPending]);

  return (
    <>
      {/* Always there, so that a screen reader notices the text when it appears. No status role:
          a page's own status stays the only one. */}
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {isAnnounced ? label : ""}
      </span>
      {isPending && (
        <div
          aria-hidden="true"
          data-navigation-progress=""
          className="pointer-events-none fixed inset-x-0 top-0 z-50 overflow-hidden bg-navy-800"
        >
          {/* A border, not a background: it stays in forced-colours mode. */}
          <div className="w-2/5 border-t-4 border-sky-300 motion-safe:animate-navigation-progress" />
        </div>
      )}
    </>
  );
}

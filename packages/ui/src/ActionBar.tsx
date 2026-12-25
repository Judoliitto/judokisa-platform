import { useRef, type ReactNode } from "react";
import { useReservedSpace } from "./reserved-space.ts";

export interface ActionBarProps {
  /** The task's buttons, the main one last, e.g. "Takaisin" and "Vahvista". */
  children: ReactNode;
  /** A line above the buttons, e.g. "2 henkilöä valittu". */
  summary?: ReactNode;
}

/**
 * A task's own actions (design-system.md §5, BR-UI-011). Below 1024 px it sticks to the bottom
 * of the window, in place of the bottom bar: the page passes `bottomNav={false}` to PageShell.
 * It lies over the bottom bar, should a page show both. From 1024 px, and in a window under 30rem high, it is simply the end of the content.
 * Make it the last child of the content column that has the phone's 16 px side padding.
 */
export function ActionBar({ children, summary }: ActionBarProps) {
  const ref = useRef<HTMLDivElement>(null);

  useReservedSpace(ref, true);

  return (
    <div
      ref={ref}
      data-action-bar=""
      className="flex flex-col gap-2 bg-bg py-3 max-lg:tall:sticky max-lg:tall:bottom-0 max-lg:tall:z-20 max-lg:tall:-mx-4 max-lg:tall:border-t max-lg:tall:border-line max-lg:tall:px-4 max-lg:tall:pb-action-bar"
    >
      {summary !== undefined && <div className="text-meta text-muted">{summary}</div>}
      {/* The padding keeps the skewed corners inside the window. */}
      <div className="flex flex-wrap items-stretch gap-3 px-1 text-center hyphens-auto wrap-anywhere *:min-w-0 *:grow">
        {children}
      </div>
    </div>
  );
}

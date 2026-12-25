import { useRef, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { useReservedSpace } from "./reserved-space.ts";

export interface SelectionBarProps {
  /** Names the bar, e.g. "Valitut kilpailijat". */
  label: string;
  /** How many are chosen; without any the bar is not shown. */
  count: number;
  /** "3 valittu". */
  selected: ReactNode;
  /** A second line, e.g. how many of them the filters hide. */
  hidden?: ReactNode;
  clearLabel: string;
  onClear: () => void;
  /** What to do with the chosen rows: buttons for a navy surface, after "Clear". */
  actions?: ReactNode;
}

/**
 * What is chosen in a list (design-system.md §5): a navy bar that sticks to the bottom of the
 * window while the list is on screen, and rests after it, so it never covers the last row. In a
 * window under 30rem high it just follows the list. Below 1024 px it takes the place of the
 * bottom bar: the page hides that. FilterTable draws it.
 */
export function SelectionBar({
  label,
  count,
  selected,
  hidden,
  clearLabel,
  onClear,
  actions,
}: SelectionBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isShown = count > 0;
  useReservedSpace(ref, isShown);

  // The live region stays while nothing is chosen, so that the first count is announced too.
  return (
    <div
      ref={ref}
      {...(isShown && { role: "region", "aria-label": label })}
      data-surface="navy"
      {...(isShown && { "data-action-bar": "" })}
      className={
        isShown
          ? "flex flex-wrap items-center gap-x-4 gap-y-2 bg-navy-600 px-4 py-3 text-on-navy tall:sticky tall:bottom-0 tall:z-20 tall:pb-action-bar max-lg:-mx-4 lg:px-10"
          : "sr-only"
      }
    >
      <p role="status" className="min-w-0 grow basis-line-part">
        {isShown && (
          <>
            <span className="block font-bold">{selected}</span>
            {hidden && <span className="block text-meta text-on-navy-muted">{hidden}</span>}
          </>
        )}
      </p>
      {isShown && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="secondary-on-navy" onPress={onClear}>
            {clearLabel}
          </Button>
          {actions}
        </div>
      )}
    </div>
  );
}

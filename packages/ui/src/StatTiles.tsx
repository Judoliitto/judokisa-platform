import type { ReactNode } from "react";
import { cx } from "./classes.ts";

export interface StatTile {
  /** What the figure is, e.g. "Kilpailut". */
  label: string;
  value: ReactNode;
  /** Takes the whole row; the others are three to a row. */
  isWide?: boolean;
}

export interface StatTilesProps {
  items: readonly StatTile[];
}

/** Key figures as tiles, a large value over its label (record statistics). */
export function StatTiles({ items }: StatTilesProps) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map(({ label, value, isWide }) => (
        <div
          key={label}
          className={cx(
            "flex min-w-0 flex-col-reverse items-center justify-end gap-1 rounded-sm bg-surface px-1 py-3 text-center shadow-card",
            isWide && "col-span-3",
          )}
        >
          <dt className="max-w-full text-label font-bold tracking-wide wrap-anywhere text-muted uppercase">
            {label}
          </dt>
          <dd className="flex min-h-8 flex-wrap items-center justify-center gap-2 font-display text-section font-extrabold text-navy-600 italic">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

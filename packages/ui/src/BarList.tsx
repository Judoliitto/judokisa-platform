import { cx } from "./classes.ts";

export interface BarListItem {
  label: string;
  value: number;
}

export interface BarListProps {
  items: readonly BarListItem[];
}

/**
 * Counts side by side as bars, the largest one full (record statistics). The bars are
 * decorative: every count is there as a number.
 */
export function BarList({ items }: BarListProps) {
  const max = Math.max(1, ...items.map(({ value }) => value));
  return (
    <ul className="flex flex-col gap-2">
      {items.map(({ label, value }) => (
        <li key={label} className="flex items-center gap-3 font-semibold">
          <span className="w-20 shrink-0 wrap-anywhere hyphens-auto">{label}</span>
          <span aria-hidden="true" className="h-3 min-w-0 flex-1 bg-neutral-bg">
            <span
              className={cx("block h-full bg-navy-600", value > 0 && "shadow-control")}
              style={{ width: `${String(Math.round((value / max) * 1000) / 10)}%` }}
            />
          </span>
          <span className="min-w-8 text-right font-bold tabular-nums">{value}</span>
        </li>
      ))}
    </ul>
  );
}

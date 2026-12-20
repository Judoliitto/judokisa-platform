import { cx } from "./classes.ts";

export interface CapacityBarProps {
  /** Places taken. */
  value: number;
  /** All places. */
  max: number;
  /** navy while places are left; warning when full. */
  tone?: "navy" | "warning";
}

/**
 * How full a competition is, as a bar (F1 overview). Decorative: the numbers are always shown
 * as text next to it (BR-UI-009), so screen readers skip the bar.
 */
export function CapacityBar({ value, max, tone = "navy" }: CapacityBarProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-line">
      <div
        className={cx("h-full rounded-full", tone === "warning" ? "bg-warning-bar" : "bg-navy-600")}
        style={{ width: `${String(Math.round(share * 1000) / 10)}%` }}
      />
    </div>
  );
}

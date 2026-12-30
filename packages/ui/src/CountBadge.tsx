import { cx } from "./classes.ts";

export interface CountBadgeProps {
  /** How many wait for the reader. Nothing is drawn at zero. */
  count: number;
  /** The full count in words, from the message catalogue. */
  label: string;
}

const STYLES = {
  outline: "min-w-7 border-2 border-navy-600 px-2 text-navy-600",
  tab: "min-w-6 border-2 border-navy-600 px-1 text-label text-navy-600",
  filled: "min-w-6 border border-navy-600 bg-navy-600 px-1 text-label text-on-navy",
  onNavy: "min-w-6 border border-sky-500 bg-sky-500 px-1 text-label text-navy-800",
};

/** The number of waiting things (design-system.md §5). */
export function CountBadge({
  count,
  label,
  variant = "outline",
  showLabel = false,
}: CountBadgeProps & { variant?: keyof typeof STYLES; showLabel?: boolean }) {
  if (count <= 0) return null;

  return (
    <>
      <span className={showLabel ? "min-w-0 text-label text-muted normal-case" : "sr-only"}>
        {label}
      </span>
      <span
        aria-hidden="true"
        className={cx(
          "shrink-0 rounded-full text-center font-bold tracking-normal whitespace-nowrap tabular-nums",
          STYLES[variant],
        )}
      >
        {count > 99 ? "99+" : count}
      </span>
    </>
  );
}

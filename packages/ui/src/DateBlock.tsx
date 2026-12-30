import { cx } from "./classes.ts";

export type DateBlockTone = "navy" | "muted";

export interface DateBlockProps {
  /** The day or days, e.g. "12" or "17–18". */
  day: string;
  /** The month, short, from the message catalogue, e.g. "joulu" or "huhti–touko". */
  month: string;
  /** navy: upcoming. muted: cancelled or past. */
  tone?: DateBlockTone;
}

const TONES: Record<DateBlockTone, { box: string; month: string }> = {
  navy: { box: "bg-navy-600 text-on-navy", month: "text-sky-200" },
  muted: { box: "bg-muted text-on-navy", month: "text-on-navy-muted" },
};

/**
 * The skewed date block at the start of a competition row (prototype calendar). Decorative:
 * the row states the full date in text, so the block is hidden from screen readers.
 */
export function DateBlock({ day, month, tone = "navy" }: DateBlockProps) {
  const colours = TONES[tone];
  return (
    <span
      aria-hidden="true"
      className={cx(
        "flex size-16 shrink-0 skew-block flex-col items-center justify-center shadow-control lg:h-18 lg:w-20",
        colours.box,
      )}
    >
      <span className="flex unskew-block flex-col items-center">
        <span className="font-display text-section leading-none font-extrabold whitespace-nowrap">
          {day}
        </span>
        <span
          className={cx(
            "pt-1 font-body text-label leading-none font-bold tracking-wide whitespace-nowrap uppercase",
            colours.month,
          )}
        >
          {month}
        </span>
      </span>
    </span>
  );
}

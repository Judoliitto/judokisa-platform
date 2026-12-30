import { cx } from "./classes.ts";

export interface MedalProps {
  /** The placement: gold, silver and bronze for 1 to 3, grey for the rest. */
  place: number;
  /** Read in place of the number, e.g. "3. sija". Without it the medal is decorative. */
  label?: string;
}

const TONES: Record<number, string> = {
  1: "bg-medal-gold text-ink shadow-medal",
  2: "bg-medal-silver text-ink shadow-medal",
  3: "bg-medal-bronze text-ink shadow-medal",
};

/** A placement as a circle with its number, never by colour alone (BR-UI-009). */
export function Medal({ place, label }: MedalProps) {
  return (
    <span
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cx(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full font-display text-athlete font-extrabold not-italic",
        TONES[place] ?? "bg-neutral-bg text-neutral-fg",
      )}
    >
      {place}
    </span>
  );
}

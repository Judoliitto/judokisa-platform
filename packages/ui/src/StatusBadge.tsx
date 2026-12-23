import type { ReactNode } from "react";
import { cx } from "./classes.ts";

/** success: open, live. warning: full, waiting list. error: cancelled. neutral: closed, completed, not open.
 * info: no state, a plain mark such as "Minä". */
export type StatusTone = "success" | "warning" | "error" | "neutral" | "info";

export interface StatusBadgeProps {
  tone: StatusTone;
  /**
   * dot: a coloured dot and text, for lists and cards on white. chip: text on the tone's
   * background, which also reads on navy (the competition header).
   */
  variant?: "dot" | "chip";
  /** The status in words, from the message catalogue: never colour alone (BR-UI-009). */
  children: ReactNode;
}

// Text colour, and the colour of the dot in front of it (decorative; the text carries the meaning).
const TONES: Record<StatusTone, { text: string; dot: string }> = {
  success: { text: "text-success-fg", dot: "bg-success-dot" },
  warning: { text: "text-warning-fg", dot: "bg-warning-bar" },
  error: { text: "text-error-fg", dot: "bg-error-fg" },
  neutral: { text: "text-neutral-fg", dot: "bg-disabled" },
  info: { text: "text-navy-800", dot: "bg-sky-500" },
};

const CHIPS: Record<StatusTone, string> = {
  success: "bg-success-bg text-success-fg",
  warning: "bg-warning-bg text-warning-fg",
  error: "bg-error-bg text-error-fg",
  neutral: "bg-neutral-bg text-neutral-fg",
  info: "bg-sky-50 text-navy-800",
};

/** A status in a list row or card: a coloured dot and the status text (design-system.md §5). */
export function StatusBadge({ tone, variant = "dot", children }: StatusBadgeProps) {
  if (variant === "chip") {
    return (
      <span
        className={cx(
          "inline-block max-w-full rounded-sm px-2 py-1 text-meta font-bold hyphens-auto wrap-anywhere",
          CHIPS[tone],
        )}
      >
        {children}
      </span>
    );
  }
  const { text, dot } = TONES[tone];
  return (
    <span
      className={cx("inline-flex max-w-full items-baseline gap-2 text-meta font-semibold", text)}
    >
      <span aria-hidden="true" className={cx("size-2 shrink-0 self-center rounded-full", dot)} />
      {/* Long Finnish words hyphenate, or break, rather than overflow (design-system.md §11). */}
      <span className="min-w-0 hyphens-auto wrap-anywhere">{children}</span>
    </span>
  );
}

import type { ReactNode } from "react";
import { cx } from "./classes.ts";

export type RegistrationPanelTone = "open" | "full" | "neutral";

export interface RegistrationPanelProps {
  tone: RegistrationPanelTone;
  /** The small label above the heading, e.g. "Ilmoittautuminen". */
  label: string;
  /** The registration state in words, e.g. "Ilmoittautuminen on auki". */
  heading: string;
  /** Deadline, countdown, capacity and notes. */
  children?: ReactNode;
  /** The main action, e.g. the register link, beside the text on the web. */
  action?: ReactNode;
  /** The heading level by where the panel sits. Default 2. */
  headingLevel?: 2 | 3;
}

const TONES: Record<RegistrationPanelTone, { border: string; heading: string }> = {
  open: { border: "border-navy-600", heading: "text-success-fg" },
  full: { border: "border-warning-bar", heading: "text-warning-fg" },
  neutral: { border: "border-border", heading: "text-ink" },
};

/**
 * The registration state of a competition on its overview (F1; features/competitions.md §5
 * "Overview"): open, full, not open yet or closed, with the deadline and how full it is.
 */
export function RegistrationPanel({
  tone,
  label,
  heading,
  children,
  action,
  headingLevel = 2,
}: RegistrationPanelProps) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  const { border, heading: headingColour } = TONES[tone];
  return (
    <section
      aria-label={label}
      className={cx(
        "flex flex-col gap-5 rounded-lg border-2 bg-bg p-4 shadow-card lg:flex-row lg:items-center lg:rounded-sm lg:p-6",
        border,
      )}
    >
      {/* Long Finnish words hyphenate, or break, rather than overflow (design-system.md §11). */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 hyphens-auto wrap-anywhere">
        <p className="text-label font-bold tracking-wide text-muted uppercase">{label}</p>
        <Heading
          className={cx(
            "font-display text-card-title font-extrabold hyphens-auto italic",
            headingColour,
          )}
        >
          {heading}
        </Heading>
        {children}
      </div>
      {action !== undefined && <div className="shrink-0">{action}</div>}
    </section>
  );
}

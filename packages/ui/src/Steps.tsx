import { cx } from "./classes.ts";

export interface StepsProps {
  /** Accessible name, e.g. "Ilmoittautumisen vaiheet". */
  label: string;
  /** The steps' names in order, e.g. "Kuka", "Sarjat", "Vahvistus". */
  steps: readonly string[];
  /** The index of the current step, from 0. */
  current: number;
  /** Read after the name of a step already done, e.g. "valmis". */
  doneLabel: string;
}

/**
 * Where the user is in a task of several steps (design-system.md §5). Not links: the task's
 * buttons move between the steps.
 */
export function Steps({ label, steps, current, doneLabel }: StepsProps) {
  return (
    <nav aria-label={label}>
      <ol className="flex gap-3 lg:gap-6">
        {steps.map((step, index) => {
          const isCurrent = index === current;
          const isDone = index < current;
          return (
            <li
              key={step}
              {...(isCurrent && { "aria-current": "step" as const })}
              className="flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:flex-none"
            >
              <span
                className={cx(
                  "skew-block flex size-8 shrink-0 items-center justify-center border-outline font-display text-tab font-extrabold",
                  isCurrent && "border-navy-600 bg-navy-600 text-on-navy",
                  isDone && "border-sky-500 bg-sky-500 text-navy-800",
                  !isCurrent && !isDone && "border-border bg-bg text-muted",
                )}
              >
                <span className="unskew-block">{index + 1}</span>
              </span>
              <span
                className={cx(
                  "min-w-0 text-meta wrap-anywhere hyphens-auto",
                  isCurrent ? "font-bold text-navy-600" : "text-muted",
                )}
              >
                {step}
                {isDone && <span className="sr-only">, {doneLabel}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

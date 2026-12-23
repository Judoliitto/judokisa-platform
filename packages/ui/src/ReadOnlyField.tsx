import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { LABEL } from "./field-parts.tsx";

export interface ReadOnlyFieldProps {
  label: string;
  /** The value; nothing, null or "" shows `emptyText`. */
  value?: ReactNode;
  /** Shown when there is no value, e.g. "Ei asetettu". */
  emptyText: string;
  /** Why it can't be changed, e.g. "Vain huoltaja voi muuttaa tätä.": shown under the value. */
  reason?: ReactNode;
}

/** A value the reader may see and not change (design-system.md §5). */
export function ReadOnlyField({ label, value, emptyText, reason }: ReadOnlyFieldProps) {
  const empty = value === undefined || value === null || value === "";
  return (
    <dl className="flex min-w-0 flex-col gap-1">
      <dt className={`${LABEL} text-muted`}>{label}</dt>
      <dd className="flex min-h-11 items-center rounded-sm bg-surface px-3 py-2 text-body wrap-anywhere">
        {empty ? <span className="text-meta text-muted">{emptyText}</span> : value}
      </dd>
      {reason !== undefined && (
        <dd>
          <ReadOnlyNote>{reason}</ReadOnlyNote>
        </dd>
      )}
    </dl>
  );
}

/**
 * The note of a read-only section, e.g. "Vain kilpailunjohtaja voi muuttaa tätä.": a lock and
 * the reason.
 */
export function ReadOnlyNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-meta font-semibold text-muted">
      <Lock aria-hidden="true" className="size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

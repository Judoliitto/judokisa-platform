import { ArrowRight } from "./icons.ts";

export interface ValueChangeSide {
  /** E.g. "Nyt" or "Uusi". */
  label: string;
  /** E.g. a date of birth, "9.3.2009". */
  value: string;
  /** What follows from it, e.g. "17 vuotta". */
  detail?: string | undefined;
}

export interface ValueChangeProps {
  before: ValueChangeSide;
  after: ValueChangeSide;
}

function Side({ label, value, detail }: ValueChangeSide) {
  return (
    <dl className="min-w-0 flex-1 wrap-anywhere">
      <dt className="text-meta text-muted">{label}</dt>
      <dd className="font-bold tabular-nums">{value}</dd>
      {detail !== undefined && <dd className="text-meta text-muted">{detail}</dd>}
    </dl>
  );
}

/** A value as it is and as it would be, e.g. a corrected date of birth (design-system.md §5). */
export function ValueChange({ before, after }: ValueChangeProps) {
  return (
    <div className="flex items-center gap-3 rounded-sm bg-surface p-3">
      <Side {...before} />
      <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
      <Side {...after} />
    </div>
  );
}

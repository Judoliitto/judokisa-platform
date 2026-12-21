// The label, hint and error that the field components share. Internal to packages/ui.
import { cx } from "./classes.ts";

export interface FieldLabelProps {
  /** A short plain remark after the label, e.g. "valinnainen" (optional). */
  note?: string | undefined;
  /** A warning chip after the label, e.g. "Tarvitaan julkaisuun". Part of the field's name. */
  flag?: string | undefined;
}

export const LABEL = "text-label font-semibold tracking-wide uppercase";
export const DESCRIPTION = "text-meta text-muted";
export const ERROR = "text-meta font-semibold text-error-fg";

/** The box around a single-line value, with its border states and focus ring. */
export const BOX =
  "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-sm border-outline border-border-strong bg-bg px-3 field-focus";
/** The input inside a BOX: the box draws the border and the focus ring. */
export const BOX_INPUT =
  "min-w-0 flex-1 self-stretch bg-transparent py-2 font-body text-body text-ink outline-hidden placeholder:text-muted";

/** The inside of a label or legend: the text and what follows it. */
export function LabelText({
  label,
  note,
  flag,
  tone = "muted",
}: FieldLabelProps & { label: string; tone?: "muted" | "navy" }) {
  return (
    <>
      <span className={cx(LABEL, tone === "navy" ? "text-navy-600" : "text-muted")}>{label}</span>
      {flag && (
        <span className="ml-2 rounded-sm bg-warning-bg px-2 text-label font-bold text-warning-fg">
          {flag}
        </span>
      )}
      {note && <span className="ml-2 text-label text-muted">{note}</span>}
    </>
  );
}

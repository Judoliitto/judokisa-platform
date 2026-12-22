export interface ActingForProps {
  /** What the name is, e.g. "Ilmoittaja" or "Toimit henkilön puolesta". */
  label: string;
  /** The person: who registers, or whose data is shown. */
  name: string;
}

/**
 * Whose data is shown, or in whose name something is done (design-system.md §5; ux-brief §3).
 * Always in words, so it doesn't depend on the tint.
 */
export function ActingFor({ label, name }: ActingForProps) {
  return (
    <p className="rounded-sm bg-sky-50 px-3 py-2 text-meta font-bold text-navy-800 wrap-anywhere hyphens-auto">
      {label}: {name}
    </p>
  );
}

export interface CountBadgeProps {
  /** How many wait for the reader. The page draws nothing at zero. */
  count: number;
  /** The count in words, from the message catalogue: a screen reader hears this, not the number. */
  label: string;
}

/** The number of waiting things on a row (design-system.md §5). */
export function CountBadge({ count, label }: CountBadgeProps) {
  return (
    <>
      <span
        aria-hidden="true"
        className="min-w-7 rounded-full border-2 border-navy-600 px-2 text-center font-bold text-navy-600"
      >
        {count}
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

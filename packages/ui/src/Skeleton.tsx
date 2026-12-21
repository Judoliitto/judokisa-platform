export interface SkeletonProps {
  /** What is loading, for screen readers, e.g. "Ladataan kilpailua". */
  label: string;
  /** How many rows the placeholder shows. Default 3. */
  rows?: number;
}

/** A placeholder while a page's data loads (design-system.md §5): quiet bars, announced once. */
export function Skeleton({ label, rows = 3 }: SkeletonProps) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <span
          key={row}
          aria-hidden="true"
          className="h-16 rounded-sm bg-surface motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

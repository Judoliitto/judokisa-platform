import type { ReactNode } from "react";

export interface Instruction {
  /** What to do, in a few words. */
  title: string;
  /** How, or why. */
  children?: ReactNode;
}

export interface InstructionListProps {
  items: readonly Instruction[];
}

/** Things to do in order, numbered (design-system.md §5). Not the progress of a task: Steps. */
export function InstructionList({ items }: InstructionListProps) {
  return (
    <ol className="flex flex-col">
      {items.map(({ title, children }, index) => (
        <li key={title} className="flex gap-4 border-t border-line py-4">
          {/* The list itself gives the number to a screen reader. */}
          <span
            aria-hidden="true"
            className="w-8 shrink-0 font-display text-section font-extrabold text-navy-600 italic"
          >
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col wrap-anywhere hyphens-auto">
            <span className="font-bold">{title}</span>
            {children && <span className="text-muted">{children}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

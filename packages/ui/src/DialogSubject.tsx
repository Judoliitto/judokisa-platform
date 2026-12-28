import type { ReactNode } from "react";
import { Avatar } from "./Avatar.tsx";

export interface DialogSubjectProps {
  /** The person's name. */
  name: string;
  /** What tells two people of one name apart, e.g. "s. 1988 · Espoon JK" and the email. */
  details: ReactNode;
}

/** Whom a dialog is about to act on: initials, the name and the details (design-system.md §5). */
export function DialogSubject({ name, details }: DialogSubjectProps) {
  return (
    <div className="flex items-center gap-3 rounded-sm bg-surface p-3">
      <Avatar name={name} tone="solid" />
      <div className="flex min-w-0 flex-col wrap-anywhere">
        <p className="font-bold">{name}</p>
        <div className="text-meta text-muted">{details}</div>
      </div>
    </div>
  );
}

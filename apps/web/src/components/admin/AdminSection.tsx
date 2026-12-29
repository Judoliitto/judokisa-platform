// A headed section of a page of the administration, with its action beside the heading.
import { useId, type ReactNode } from "react";
import { SECTION_HEADING } from "../omat/parts";

export function AdminSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <div className={`flex flex-wrap items-end justify-between gap-3 ${SECTION_HEADING}`}>
        <h2 id={id} className="min-w-0">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

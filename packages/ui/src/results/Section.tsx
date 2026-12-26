import type { ReactNode } from "react";

/** A part of a class's results under a ruled heading. */
export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-navy-600 pb-2">
        <h2 className="text-section font-extrabold text-navy-600 uppercase italic">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Subheading({ children }: { children: ReactNode }) {
  return <h3 className="text-card-title font-extrabold italic">{children}</h3>;
}

import type { ReactNode } from "react";
import { cx } from "../classes.ts";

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

/** level 4 is a heading under another subheading. */
export function Subheading({ children, level = 3 }: { children: ReactNode; level?: 3 | 4 }) {
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <Heading className={cx("font-extrabold italic", level === 3 ? "text-card-title" : "text-body")}>
      {children}
    </Heading>
  );
}

import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

export function ProfileSection({
  title,
  id,
  headingLevel = 2,
  isWide = false,
  children,
}: {
  title: string;
  /** For links to the section, as `#id`. */
  id?: string;
  /** By where the section sits. Default 2. */
  headingLevel?: 2 | 3;
  /** The fields in two columns from lg. */
  isWide?: boolean;
  children: ReactNode;
}) {
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  const { hash } = useLocation();
  const section = useRef<HTMLElement>(null);
  const isTarget = id !== undefined && hash === `#${id}`;
  // The browser looks for the target before the person has loaded, so the section goes there itself.
  useEffect(() => {
    if (isTarget) section.current?.focus();
  }, [isTarget]);

  return (
    <section
      ref={section}
      {...(id !== undefined && { id, tabIndex: -1 })}
      className="flex flex-col gap-4 border-t border-line pt-3 first:border-t-0 first:pt-0"
    >
      <Heading className="text-label font-extrabold tracking-wide text-muted uppercase">
        {title}
      </Heading>
      {isWide ? (
        <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-x-6">{children}</div>
      ) : (
        children
      )}
    </section>
  );
}

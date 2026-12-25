import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

export function ProfileSection({
  title,
  id,
  children,
}: {
  title: string;
  /** For links to the section, as `#id`. */
  id?: string;
  children: ReactNode;
}) {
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
      className="flex flex-col gap-4 border-t border-line pt-3"
    >
      <h2 className="text-label font-extrabold tracking-wide text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

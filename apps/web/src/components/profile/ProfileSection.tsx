import type { ReactNode } from "react";

export function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-3">
      <h2 className="text-label font-extrabold tracking-wide text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

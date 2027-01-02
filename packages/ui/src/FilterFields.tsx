import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";

export interface FilterFieldsProps {
  /** The button's text, e.g. "Rajaa". */
  label: string;
  /** The fields, e.g. `Select`s. */
  children: ReactNode;
}

/**
 * A search form's extra fields: in the row with the search from `lg` up, behind a button below it,
 * so a phone or a zoomed browser has them too. The fields are beside the native `<details>` rather
 * than in it, because a closed one can't be shown from CSS. They open without JavaScript, and
 * closed ones are still sent with the form. A direct child of a wrapping flex form.
 */
export function FilterFields({ label, children }: FilterFieldsProps) {
  return (
    <>
      <details className="group peer min-w-0 lg:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 font-semibold text-navy-600 [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden="true" className="size-5 shrink-0" />
          <span>{label}</span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
        </summary>
      </details>
      <div className="hidden w-full min-w-0 flex-col gap-2 peer-open:flex lg:flex lg:w-auto lg:flex-row lg:flex-wrap lg:items-center">
        {children}
      </div>
    </>
  );
}

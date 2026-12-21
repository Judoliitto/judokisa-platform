import { useId } from "react";
import { CircleAlert } from "lucide-react";
import { LABEL } from "./field-parts.tsx";
import { Link } from "./Link.tsx";

export interface SectionNavItem {
  /** The section's address, e.g. "#perustiedot". */
  href: string;
  label: string;
  /** What the section lacks, in a word, e.g. "puuttuu". Part of the link's name. */
  marker?: string;
}

export interface SectionNavProps {
  /** The visible heading, which also names the navigation, e.g. "Osiot". */
  label: string;
  items: readonly SectionNavItem[];
}

/** The sections of a long page as a list of links (design-system.md §5). */
export function SectionNav({ label, items }: SectionNavProps) {
  const id = useId();
  return (
    <nav aria-labelledby={id} className="flex flex-col gap-2">
      <p id={id} className={`${LABEL} text-muted`}>
        {label}
      </p>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <Link variant="section" href={item.href}>
              <span className="min-w-0">{item.label}</span>
              {item.marker && (
                <span className="inline-flex shrink-0 items-center gap-1 text-meta text-warning-fg">
                  <CircleAlert aria-hidden="true" className="size-4" />
                  {item.marker}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

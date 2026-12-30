import { Link } from "./Link.tsx";

export interface ChipNavItem {
  href: string;
  /** The visible name, e.g. "P15". */
  label: string;
  /** A number after the name, e.g. how many weight classes the category has. */
  count?: number;
  /** Read before the name, e.g. "U15 pojat, ". */
  nameBefore?: string;
  /** Read after the count, e.g. " painoluokkaa". */
  countUnit?: string;
  current?: boolean;
}

export interface ChipNavProps {
  /** Names the navigation, e.g. "Sarja". */
  label: string;
  items: readonly ChipNavItem[];
}

/**
 * A row of rounded links that wraps, for one of a few parts of a page that each have their own
 * address (design-system.md §5). Following one keeps the page where it is scrolled.
 * On the phone, where there are often several rows, they are centred.
 */
export function ChipNav({ label, items }: ChipNavProps) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2 max-md:justify-center">
        {items.map((item) => (
          <li key={item.href} className="flex min-w-0">
            <Link
              variant="chip"
              href={item.href}
              routerOptions={{ preventScrollReset: true }}
              {...(item.current && { "aria-current": "page" as const })}
            >
              {item.nameBefore && <span className="sr-only">{item.nameBefore}</span>}
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span className="text-meta font-regular">
                  {" "}
                  {item.count}
                  {item.countUnit && <span className="sr-only">{item.countUnit}</span>}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

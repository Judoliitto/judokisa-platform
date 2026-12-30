import { useEffect, useRef } from "react";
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
 * A row of rounded links, for one of a few parts of a page that each have their own
 * address (design-system.md §5). Following one keeps the page where it is scrolled.
 * On the web the row wraps. On the phone it is one row that scrolls sideways, out to the edges of
 * the window, so it goes in a page with the usual 16 px side padding.
 */
export function ChipNav({ label, items }: ChipNavProps) {
  const list = useRef<HTMLUListElement>(null);
  const current = items.find((item) => item.current)?.href;

  // Brings the current chip into a scrolling row. Only the row moves, never the page.
  useEffect(() => {
    const row = list.current;
    const chip = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !chip) return;
    const [outer, inner] = [row.getBoundingClientRect(), chip.getBoundingClientRect()];
    const { paddingLeft, paddingRight } = getComputedStyle(row);
    const start = outer.left + parseFloat(paddingLeft);
    const end = outer.right - parseFloat(paddingRight);
    if (inner.left < start) row.scrollLeft += inner.left - start;
    else if (inner.right > end) row.scrollLeft += inner.right - end;
  }, [current]);

  return (
    <nav aria-label={label}>
      {/* The vertical padding leaves room for the focus ring, which a scrolling row would cut. */}
      <ul
        ref={list}
        className="flex gap-2 max-lg:-mx-4 max-lg:-my-1 max-lg:scrollbar-none max-lg:overflow-x-auto max-lg:py-1 max-lg:pl-4 max-lg:fade-end lg:flex-wrap"
      >
        {items.map((item) => (
          <li key={item.href} className="flex max-lg:shrink-0 max-lg:whitespace-nowrap lg:min-w-0">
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

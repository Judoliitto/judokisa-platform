import { useEffect, useRef } from "react";
import { cx } from "./classes.ts";
import { Link } from "./Link.tsx";

export interface TabNavItem {
  href: string;
  /** The tab's name, from the message catalogue. */
  label: string;
  /** The page shown now: marked with aria-current="page" and the underline. */
  current?: boolean;
}

export interface TabNavProps {
  /** Names the navigation for screen readers, e.g. "Kilpailun sivut". */
  label: string;
  items: readonly TabNavItem[];
  /**
   * What tabs that don't fit do. wrap: a new row, so none is hidden off screen (public pages,
   * BR-UI-008). scroll: one row that scrolls sideways, as on the management pages.
   */
  overflow?: "wrap" | "scroll";
}

/**
 * The sticky tab bar of a page with several subpages, such as a competition (design-system.md
 * §5 "Tabs"). Each tab is a page of its own with its own address, so the tabs are links in a
 * navigation landmark, not an ARIA tab list.
 */
export function TabNav({ label, items, overflow = "wrap" }: TabNavProps) {
  const list = useRef<HTMLUListElement>(null);
  const current = items.find((item) => item.current)?.href;

  // Brings the current tab into a scrolling row. Only the row moves, never the page.
  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !tab) return;
    const [outer, inner] = [row.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) {
      row.scrollLeft += inner.left - outer.left;
    }
  }, [current]);

  return (
    <nav aria-label={label} data-tab-nav className="sticky top-0 z-10 border-b border-line bg-bg">
      <ul
        ref={list}
        className={cx(
          "mx-auto flex max-w-page px-2 lg:px-8",
          overflow === "scroll" ? "scrollbar-none overflow-x-auto" : "flex-wrap",
        )}
      >
        {items.map((item) => (
          <li
            key={item.href} // A scrolling row keeps each name on one line. In a wrapping one, a name wider than
            // the window (large text) breaks rather than pushing the page sideways.
            className={cx("flex", overflow === "scroll" ? "shrink-0 whitespace-nowrap" : "min-w-0")}
          >
            <Link
              variant="tab"
              href={item.href}
              {...(item.current ? { "aria-current": "page" as const } : {})}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

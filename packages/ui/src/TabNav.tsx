import { useEffect, useRef } from "react";
import { CountBadge, type CountBadgeProps } from "./CountBadge.tsx";
import { cx } from "./classes.ts";
import { Link } from "./Link.tsx";

export interface TabNavItem {
  href: string;
  /** The tab's name, from the message catalogue. */
  label: string;
  /** The page shown now: marked with aria-current="page" and the underline. */
  current?: boolean;
  /** When set, the tab reserves a badge slot even at zero, so a change doesn't move the tabs. */
  count?: CountBadgeProps;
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
  /**
   * The tabs switch a part of the page, below or beside other content: they line up with that part,
   * and opening one leaves the page where it is scrolled.
   */
  isInContent?: boolean;
}

/**
 * While the bar sticks, what takes focus after it scrolls clear of it (WCAG 2.4.11): styles.css
 * gives that content this room as its scroll margin. What sticks under the bar, such as a
 * FilterTable's headings, takes the bar's height. The height varies, as the tabs wrap with long
 * names and large text. Not scroll padding on the page: with that, focusing a tab of
 * the stuck bar would itself scroll the page.
 */
function reserveSpace(bar: HTMLElement | null) {
  const { style } = document.documentElement;
  if (bar && getComputedStyle(bar).position === "sticky") {
    style.setProperty("--tab-nav-height", `${String(bar.offsetHeight)}px`);
    style.setProperty(
      "--tab-nav-room",
      `calc(${String(bar.offsetHeight)}px + 2 * var(--focus-ring))`,
    );
  } else {
    style.removeProperty("--tab-nav-room");
    style.removeProperty("--tab-nav-height");
  }
}

/**
 * The sticky tab bar of a page with several subpages, such as a competition (design-system.md
 * §5 "Tabs"). Each tab is a page of its own with its own address, so the tabs are links in a
 * navigation landmark, not an ARIA tab list. In a window under 30rem high (`tall:`) the bar
 * scrolls away with the page, as it would cover much of the window (WCAG 1.4.10, 2.4.11).
 */
export function TabNav({ label, items, overflow = "wrap", isInContent = false }: TabNavProps) {
  const bar = useRef<HTMLElement>(null);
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

  useEffect(() => {
    const nav = bar.current;
    if (!nav) return;
    const reserve = () => {
      reserveSpace(nav);
    };
    reserve();
    window.addEventListener("resize", reserve);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reserve);
    observer?.observe(nav);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reserve);
      reserveSpace(null);
    };
  }, []);

  return (
    <nav
      ref={bar}
      aria-label={label}
      data-tab-nav
      className="top-0 z-10 border-b border-line bg-bg tall:sticky"
    >
      <ul
        ref={list}
        className={cx(
          "flex",
          !isInContent && "mx-auto max-w-page px-2 lg:px-8",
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
              {...(isInContent && { routerOptions: { preventScrollReset: true } })}
              {...(item.current ? { "aria-current": "page" as const } : {})}
            >
              {item.label}
              {item.count && (
                <span className="ml-2 inline-flex w-8 shrink-0 justify-center">
                  <CountBadge {...item.count} variant="tab" />
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

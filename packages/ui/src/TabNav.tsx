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
}

/**
 * The sticky tab bar of a page with several subpages, such as a competition (design-system.md
 * §5 "Tabs"). Each tab is a page of its own with its own address, so the tabs are links in a
 * navigation landmark, not an ARIA tab list. Scrolls sideways when the tabs don't fit.
 */
export function TabNav({ label, items }: TabNavProps) {
  return (
    <nav aria-label={label} className="sticky top-0 z-10 border-b border-line bg-bg">
      <ul className="mx-auto flex max-w-page overflow-x-auto px-2 lg:px-8">
        {items.map((item) => (
          <li key={item.href} className="shrink-0">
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

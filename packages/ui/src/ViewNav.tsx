import { Link } from "./Link.tsx";

export interface ViewNavItem {
  href: string;
  label: string;
  current?: boolean;
}

export interface ViewNavProps {
  /** Names the navigation, e.g. "Tulosten näkymä". */
  label: string;
  items: readonly ViewNavItem[];
}

/**
 * A segmented control of links, for two or three views of the same content that each have their
 * own address (design-system.md §5). One skewed box, unlike the chips of ChipNav, which narrow
 * down what is shown. Following a link keeps the page where it is scrolled.
 */
export function ViewNav({ label, items }: ViewNavProps) {
  return (
    <nav aria-label={label} className="flex">
      <ul className="inline-flex max-w-full skew-control flex-wrap overflow-hidden rounded-sm border-outline border-navy-600 shadow-control">
        {items.map((item) => (
          <li key={item.href} className="flex min-w-0">
            <Link
              variant="segment"
              href={item.href}
              routerOptions={{ preventScrollReset: true }}
              {...(item.current && { "aria-current": "page" as const })}
            >
              <span className="unskew-control">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

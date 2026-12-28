import { Button as AriaButton } from "react-aria-components";
import { cx } from "./classes.ts";
import { CalendarDays, Menu, Search, User, type LucideIcon } from "./icons.ts";
import { BAR_ACTIVE, BAR_IDLE, BAR_ITEM, Link } from "./Link.tsx";
import type { NavigationLink, NavigationSection } from "./navigation.ts";

export interface BottomNavProps {
  /** Accessible name of the navigation, e.g. "Päävalikko". */
  label: string;
  /** The app's list of links; the bar draws those with `main`, in the list's order. */
  links: readonly NavigationLink[];
  /** The page's section, whose link is marked with aria-current="page". */
  section?: NavigationSection | undefined;
  /** "Valikko". */
  menuLabel: string;
  /** While Valikko is open, its button is the active item. */
  isMenuOpen: boolean;
  onMenuPress: () => void;
}

// The administration is never in the bar (BR-UI-011): on its pages no item is current.
type BarSection = Exclude<NavigationSection, "admin">;

const ICONS: Record<BarSection, LucideIcon> = {
  competitions: CalendarDays,
  search: Search,
  personal: User,
};

/**
 * The fixed bar of the phone and tablet (design-system.md §5.3): Kilpailut, Haku, Omat and
 * Valikko. Not shown from the web layout up, nor when the window is under 30rem high; PageShell
 * then shows Valikko in the header (BR-UI-011).
 */
export function BottomNav({
  label,
  links,
  section,
  menuLabel,
  isMenuOpen,
  onMenuPress,
}: BottomNavProps) {
  return (
    <nav
      aria-label={label}
      data-bottom-nav=""
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-bg pb-safe short:hidden lg:hidden"
    >
      <ul className="flex min-h-16">
        {links
          .filter(
            (link): link is NavigationLink & { section: BarSection } =>
              link.main === true && link.section !== "tasks" && link.section !== "admin",
          )
          .map((link) => {
            const Icon = ICONS[link.section];
            const isCurrent = link.section === section;
            return (
              <li key={link.href} className="flex min-w-0 flex-1">
                <Link
                  href={link.href}
                  variant={isCurrent && !isMenuOpen ? "barCurrent" : "bar"}
                  {...(isCurrent && !isMenuOpen ? { "aria-current": "page" as const } : {})}
                >
                  <Icon aria-hidden="true" className="size-6" />
                  {link.label}
                </Link>
              </li>
            );
          })}
        <li className="flex min-w-0 flex-1">
          <AriaButton
            aria-haspopup="dialog"
            aria-expanded={isMenuOpen}
            onPress={onMenuPress}
            className={cx("cursor-pointer", BAR_ITEM, isMenuOpen ? BAR_ACTIVE : BAR_IDLE)}
          >
            <Menu aria-hidden="true" className="size-6" />
            {menuLabel}
          </AriaButton>
        </li>
      </ul>
    </nav>
  );
}

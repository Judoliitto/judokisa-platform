import { useRef, type ReactNode } from "react";
import { mergeProps, useFocusRing, useHover, useLink, type AriaLinkOptions } from "react-aria";
import { cx } from "./classes.ts";

// What a link may hand to the app's router with the address (RouterProvider).
declare module "react-aria-components" {
  interface RouterConfig {
    /** History state for the page the link opens: what must not be in an address. */
    routerOptions: { state?: unknown; preventScrollReset?: boolean };
  }
}

export type LinkVariant =
  | "inline"
  | "quiet"
  | "standalone"
  | "action"
  | "back"
  | "header"
  | "nav"
  | "footer"
  | "card"
  | "button"
  | "tab"
  | "onNavy"
  | "section"
  | "bar"
  | "barCurrent"
  | "row"
  | "headerAction"
  | "primary"
  | "accent"
  | "chip"
  | "segment"
  | "cardHeader"
  | "tile"
  | "tileWarning";

export interface LinkProps extends Omit<AriaLinkOptions, "elementType" | "isDisabled" | "href"> {
  href: string;
  /**
   * inline: underlined, inside text. quiet: the same in the colour of the text. standalone: a link of its own, underlined on hover.
   * action: as standalone, with a 44 px target, e.g. under a PersonCard.
   * back: as action, with room for the chevron: the web's Back above a page title.
   * header and nav: on the navy header; nav marks the current page (aria-current="page").
   * footer: on the navy footer. card: the title of a card, whose whole area it makes clickable
   * (the card is `relative`). button: looks like a secondary Button, for a link that is a
   * page's main way on (e.g. "Show past competitions"); with `aria-current`, filled navy, as
   * in a row of choices such as the video page's tatami selector. tab: a tab of TabNav; the
   * current one is underlined. onNavy: an inline link on a navy band, such as a breadcrumb.
   * section: a row of SectionNav. bar and barCurrent: an item of BottomNav. row: a row of
   * Valikko; with `aria-current`, tinted with a sky edge. headerAction: Haku on the web header.
   * primary and accent: looks like that Button (skewed; counter-skew the content with
   * `unskew-control`), accent on navy. chip: one of ChipNav; the current one is filled navy.
   * segment: one of ViewNav (counter-skew the content with `unskew-control`).
   * cardHeader: the whole heading band of a results class card. tile and tileWarning: a box of ClassTiles that opens.
   */
  variant?: LinkVariant;
  /** The language of the link text, e.g. on the language switch. */
  lang?: string;
  /** The language of the page the link goes to (`hreflang`). */
  hrefLang?: string;
  id?: string;
  children: ReactNode;
}

// Shared with BottomNav's Valikko button. The active item is told by colour, weight and a
// marker on top, never by the sky marker alone (BR-UI-009).
export const BAR_ITEM =
  "relative flex min-h-11 w-full flex-col items-center justify-center gap-1 px-1 text-center text-label wrap-anywhere hyphens-auto no-underline data-focus-visible:-outline-offset-2";
export const BAR_IDLE = "font-semibold text-muted";
export const BAR_ACTIVE =
  "font-bold text-navy-600 before:absolute before:inset-x-5 before:top-0 before:h-1 before:bg-sky-500";

const SKEWED_BUTTON =
  "skew-control inline-flex min-h-11 items-center justify-center px-5 py-2 font-body text-body font-semibold no-underline shadow-control";

// A badge of ClassTiles: the weight and a number in a rounded box, at least 44 px high.
export const CLASS_TILE =
  "inline-flex min-h-11 max-w-full flex-wrap items-center justify-center gap-x-1 rounded-full border-outline pr-1 pl-3 text-body wrap-anywhere no-underline";

const VARIANTS: Record<LinkVariant, string> = {
  bar: `${BAR_ITEM} ${BAR_IDLE}`,
  barCurrent: `${BAR_ITEM} ${BAR_ACTIVE}`,
  row: "flex min-h-12 items-center justify-between gap-3 border-b border-line px-5 py-2 font-semibold text-ink no-underline data-current:bg-sky-50 data-current:text-navy-600 data-current:shadow-current data-hovered:bg-surface data-focus-visible:-outline-offset-2 data-current:data-hovered:bg-sky-50",
  headerAction:
    "inline-flex min-h-11 items-center justify-center gap-2 border-b-4 border-transparent px-2 font-bold text-on-navy no-underline data-current:border-sky-500 data-hovered:underline",
  primary: `${SKEWED_BUTTON} bg-navy-600 text-on-navy data-hovered:bg-navy-800`,
  accent: `${SKEWED_BUTTON} bg-sky-500 text-navy-800 data-hovered:bg-sky-300`,
  action:
    "inline-flex min-h-11 items-center font-semibold text-navy-600 no-underline data-hovered:text-navy-800 data-hovered:underline",
  back: "inline-flex min-h-11 items-center gap-1 font-semibold wrap-anywhere text-navy-600 no-underline data-hovered:text-navy-800 data-hovered:underline",
  inline: "text-navy-600 underline underline-offset-2 data-hovered:text-navy-800",
  quiet: "text-inherit underline underline-offset-2 data-hovered:text-navy-800",
  standalone:
    "font-semibold text-navy-600 no-underline data-hovered:text-navy-800 data-hovered:underline",
  header:
    "inline-flex min-h-11 min-w-11 items-center justify-center px-2 font-display text-tab font-bold text-on-navy uppercase data-hovered:underline",
  nav: "relative inline-flex h-full items-center border-b-4 border-transparent px-4 font-display text-tab font-bold tracking-wide text-on-navy uppercase data-current:border-sky-500 data-hovered:border-sky-300 lg:max-xl:px-2",
  footer: "text-on-navy underline underline-offset-2 data-hovered:text-sky-200",
  button:
    "inline-flex min-h-11 items-center justify-center rounded-sm border-outline border-navy-600 bg-bg px-5 py-2 font-body text-body font-semibold text-navy-600 no-underline shadow-control data-current:bg-navy-600 data-current:text-on-navy data-hovered:bg-surface data-pressed:bg-surface data-current:data-hovered:bg-navy-800",
  tab: "inline-flex min-h-12 items-center border-b-4 border-transparent px-4 font-display text-tab font-bold tracking-wide wrap-anywhere hyphens-auto text-muted uppercase no-underline data-current:border-navy-600 data-current:text-navy-600 data-hovered:text-navy-600 data-focus-visible:-outline-offset-2 lg:min-h-14",
  onNavy: "font-semibold text-on-navy underline underline-offset-2 data-hovered:text-sky-200",
  section:
    "flex min-h-11 items-center justify-between gap-3 border-b border-line px-2 font-semibold text-navy-600 no-underline data-hovered:bg-surface",
  chip: "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border-outline border-border-strong bg-bg px-4 font-semibold wrap-anywhere text-ink no-underline shadow-control data-current:border-navy-600 data-current:bg-navy-600 data-current:text-on-navy data-hovered:border-navy-600",
  segment:
    "inline-flex min-h-11 items-center bg-bg px-4 font-semibold wrap-anywhere text-navy-600 no-underline data-current:bg-navy-600 data-current:text-on-navy data-hovered:bg-surface data-focus-visible:-outline-offset-4 data-current:data-focus-visible:outline-bg data-current:data-hovered:bg-navy-800",
  cardHeader:
    "flex min-h-12 items-center gap-2 bg-surface py-1 pr-2 pl-4 text-navy-600 no-underline data-hovered:underline data-focus-visible:-outline-offset-2",
  tile: `${CLASS_TILE} border-line bg-bg text-navy-600 shadow-control data-hovered:border-navy-600`,
  tileWarning: `${CLASS_TILE} border-warning-bar bg-bg text-navy-600 shadow-control data-hovered:border-navy-600`,
  card: "text-inherit no-underline after:absolute after:inset-0 data-hovered:underline",
};

/**
 * A link: goes to another page or place. In the app it navigates on the client
 * through RouterProvider (see apps/web root.tsx). Built on React Aria's hooks rather than
 * its Link component, which drops `hreflang`.
 */
export function Link({
  variant = "inline",
  children,
  lang,
  hrefLang,
  id,
  "aria-current": ariaCurrent,
  ...props
}: LinkProps) {
  const ref = useRef<HTMLAnchorElement>(null);
  const { linkProps, isPressed } = useLink({ ...props, elementType: "a" }, ref);
  const { hoverProps, isHovered } = useHover({});
  const { focusProps, isFocusVisible } = useFocusRing();

  return (
    <a
      {...mergeProps(linkProps, hoverProps, focusProps)}
      ref={ref}
      href={props.href}
      id={id}
      lang={lang}
      hrefLang={hrefLang}
      aria-current={ariaCurrent}
      className={cx("cursor-pointer", VARIANTS[variant])}
      data-hovered={isHovered || undefined}
      data-pressed={isPressed || undefined}
      data-focus-visible={isFocusVisible || undefined}
      data-current={ariaCurrent ? true : undefined}
    >
      {children}
    </a>
  );
}

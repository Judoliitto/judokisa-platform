import { useRef, type ReactNode } from "react";
import { mergeProps, useFocusRing, useHover, useLink, type AriaLinkOptions } from "react-aria";
import { cx } from "./classes.ts";

export type LinkVariant =
  | "inline"
  | "standalone"
  | "header"
  | "nav"
  | "footer"
  | "card"
  | "button"
  | "tab"
  | "onNavy"
  | "section";

export interface LinkProps extends Omit<AriaLinkOptions, "elementType" | "isDisabled" | "href"> {
  href: string;
  /**
   * inline: underlined, inside text. standalone: a link of its own, underlined on hover.
   * header and nav: on the navy header; nav marks the current page (aria-current="page").
   * footer: on the navy footer. card: the title of a card, whose whole area it makes clickable
   * (the card is `relative`). button: looks like a secondary Button, for a link that is a
   * page's main way on (e.g. "Show past competitions"); with `aria-current`, filled navy, as
   * in a row of choices such as the video page's tatami selector. tab: a tab of TabNav; the
   * current one is underlined. onNavy: an inline link on a navy band, such as a breadcrumb.
   * section: a row of SectionNav.
   */
  variant?: LinkVariant;
  /** The language of the link text, e.g. on the language switch. */
  lang?: string;
  /** The language of the page the link goes to (`hreflang`). */
  hrefLang?: string;
  id?: string;
  children: ReactNode;
}

const VARIANTS: Record<LinkVariant, string> = {
  inline: "text-navy-600 underline underline-offset-2 data-hovered:text-navy-800",
  standalone:
    "font-semibold text-navy-600 no-underline data-hovered:text-navy-800 data-hovered:underline",
  header:
    "inline-flex min-h-11 min-w-11 items-center justify-center px-2 font-display text-tab font-bold text-on-navy uppercase data-hovered:underline",
  nav: "inline-flex h-full items-center border-b-4 border-transparent px-4 font-display text-tab font-bold tracking-wide text-on-navy uppercase data-current:border-sky-500 data-hovered:border-sky-300",
  footer: "text-on-navy underline underline-offset-2 data-hovered:text-sky-200",
  button:
    "inline-flex min-h-11 items-center justify-center rounded-sm border-outline border-navy-600 bg-bg px-5 py-2 font-body text-body font-semibold text-navy-600 no-underline data-current:bg-navy-600 data-current:text-on-navy data-hovered:bg-surface data-pressed:bg-surface data-current:data-hovered:bg-navy-800",
  tab: "inline-flex h-12 items-center border-b-4 border-transparent px-4 font-display text-tab font-bold tracking-wide whitespace-nowrap text-muted uppercase no-underline data-current:border-navy-600 data-current:text-navy-600 data-hovered:text-navy-600 data-focus-visible:-outline-offset-2 lg:h-14",
  onNavy: "font-semibold text-on-navy underline underline-offset-2 data-hovered:text-sky-200",
  section:
    "flex min-h-11 items-center justify-between gap-3 border-b border-line px-2 font-semibold text-navy-600 no-underline data-hovered:bg-surface",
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

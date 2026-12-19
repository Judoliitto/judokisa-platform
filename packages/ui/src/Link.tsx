import type { ReactNode } from "react";
import { Link as AriaLink, type LinkProps as AriaLinkProps } from "react-aria-components";
import { cx } from "./classes.ts";

export type LinkVariant = "inline" | "standalone" | "header" | "nav" | "footer";

export interface LinkProps extends Omit<AriaLinkProps, "className" | "style" | "children"> {
  href: string;
  /**
   * inline: underlined, inside text. standalone: a link of its own, underlined on hover.
   * header and nav: on the navy header; nav marks the current page (aria-current="page").
   * footer: on the navy footer.
   */
  variant?: LinkVariant;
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
};

/**
 * A link: goes to another page or place. In the app it navigates on the client
 * through RouterProvider (see apps/web root.tsx).
 */
export function Link({ variant = "inline", children, ...props }: LinkProps) {
  return (
    <AriaLink {...props} className={cx("cursor-pointer", VARIANTS[variant])}>
      {children}
    </AriaLink>
  );
}

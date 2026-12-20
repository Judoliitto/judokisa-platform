import type { ReactNode } from "react";
import logoColour from "../assets/brand/judoliitto-logo-rgb.svg";
import logoWhite from "../assets/brand/judoliitto-logo-white.svg";
import { Link } from "./Link.tsx";

export interface PageShellProps {
  /** Text of the skip link, e.g. "Siirry sisältöön". */
  skipLinkLabel: string;
  /**
   * Where the logo in the header goes, and the link's accessible name. The name
   * includes "Suomen Judoliitto", the text shown in the logo (WCAG 2.5.3).
   */
  home: { href: string; label: string };
  /** Accessible name of the main navigation, e.g. "Päävalikko". */
  navLabel: string;
  /** Main navigation links (Link variant="nav"). Shown from the web layout up. */
  nav?: ReactNode;
  /** Right side of the header: language switch, account menu. */
  actions?: ReactNode;
  /** Footer text next to the logo, naming the site and the organisation. */
  footer?: ReactNode;
  /** Footer text at the far end on the web, below on the phone. */
  footerNote?: ReactNode;
  children: ReactNode;
}

/**
 * The federation's logo, white for the navy header and footer (TRADEMARKS.md).
 * A light forced-colours theme turns those backgrounds light, so it gets the
 * colour logo. Always decorative: the text or link around it gives the name.
 */
function Logo({ className }: { className: string }) {
  return (
    <picture className="flex">
      <source
        media="(forced-colors: active) and (prefers-color-scheme: light)"
        srcSet={logoColour}
      />
      {/* width and height are the file's proportions, so nothing shifts while it loads. */}
      <img src={logoWhite} alt="" width={633} height={149} className={className} />
    </picture>
  );
}

/**
 * The page frame of every screen: skip link, header, main content and footer
 * (design-system.md §5; prototype header and footer). Phone: 56 px header and
 * 16 px sides; web: 72 px header, 40 px gutters and 1240 px max width (§4.3).
 */
export function PageShell({
  skipLinkLabel,
  home,
  navLabel,
  nav,
  actions,
  footer,
  footerNote,
  children,
}: PageShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      {/* A plain fragment link, so focus moves to <main> without client routing. */}
      <a
        href="#main"
        className="sr-only z-10 bg-bg px-4 py-3 font-semibold text-navy-600 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {skipLinkLabel}
      </a>
      <header data-surface="navy" className="bg-navy-600 text-on-navy">
        <div className="mx-auto flex min-h-14 max-w-page flex-wrap items-center gap-x-6 px-4 lg:h-18 lg:px-10">
          {/* Pulls back the link's padding, so the logo starts at the gutter. */}
          <div className="-mx-2 flex">
            <Link href={home.href} variant="header" aria-label={home.label}>
              <Logo className="h-6 w-auto lg:h-8" />
            </Link>
          </div>
          {nav ? (
            <nav aria-label={navLabel} className="hidden h-full items-stretch lg:flex">
              {nav}
            </nav>
          ) : null}
          <div className="ml-auto flex flex-wrap items-center gap-4">{actions}</div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-hidden">
        {children}
      </main>
      <footer data-surface="navy" className="bg-navy-800 text-meta text-on-navy-muted">
        <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-8 lg:flex-row lg:items-center lg:justify-between lg:px-10">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Logo className="h-6 w-auto" />
            {footer}
          </div>
          {footerNote}
        </div>
      </footer>
    </div>
  );
}

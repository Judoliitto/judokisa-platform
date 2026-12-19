import type { ReactNode } from "react";
import { Link } from "./Link.tsx";

export interface PageShellProps {
  /** Text of the skip link, e.g. "Siirry sisältöön". */
  skipLinkLabel: string;
  /** Where the site name in the header goes, and its accessible name. */
  home: { href: string; label: string };
  siteName: string;
  /** Accessible name of the main navigation, e.g. "Päävalikko". */
  navLabel: string;
  /** Main navigation links (Link variant="nav"). Shown from the web layout up. */
  nav?: ReactNode;
  /** Right side of the header: language switch, account menu. */
  actions?: ReactNode;
  /** Footer text next to the site name, e.g. the organisation. */
  footer?: ReactNode;
  /** Footer text at the far end on the web, below on the phone. */
  footerNote?: ReactNode;
  children: ReactNode;
}

/** The site name, set as the prototype's wordmark. */
function Wordmark({ siteName }: { siteName: string }) {
  return (
    <span className="font-display text-card-title font-extrabold tracking-wide uppercase italic">
      {siteName}
    </span>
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
  siteName,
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
        <div className="mx-auto flex h-14 max-w-page items-center gap-6 px-4 lg:h-18 lg:px-10">
          <Link href={home.href} variant="header" aria-label={home.label}>
            <Wordmark siteName={siteName} />
          </Link>
          {nav ? (
            <nav aria-label={navLabel} className="hidden h-full items-stretch lg:flex">
              {nav}
            </nav>
          ) : null}
          <div className="ml-auto flex items-center gap-4">{actions}</div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-hidden">
        {children}
      </main>
      <footer data-surface="navy" className="bg-navy-800 text-meta text-on-navy-muted">
        <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-8 lg:flex-row lg:items-center lg:justify-between lg:px-10">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="text-on-navy">
              <Wordmark siteName={siteName} />
            </span>
            {footer}
          </div>
          {footerNote}
        </div>
      </footer>
    </div>
  );
}

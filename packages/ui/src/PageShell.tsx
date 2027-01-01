import { useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import logoColour from "../assets/brand/judoliitto-logo-rgb.svg";
import logoWhite from "../assets/brand/judoliitto-logo-white.svg";
import { BottomNav } from "./BottomNav.tsx";
import { CountBadge, type CountBadgeProps } from "./CountBadge.tsx";
import { cx } from "./classes.ts";
import { ChevronLeft, Menu, Search } from "./icons.ts";
import { lazyPart, useLazyPart } from "./lazy-part.ts";
import { Link } from "./Link.tsx";
import {
  visibleLinks,
  type NavigationLabels,
  type NavigationLanguage,
  type NavigationLink,
  type NavigationSection,
  type NavigationSession,
} from "./navigation.ts";
import { ValikkoSheet } from "./ValikkoSheet.tsx";

interface PageShellBaseProps {
  /** Text of the skip link, e.g. "Siirry sisältöön". */
  skipLinkLabel: string;
  /**
   * Where the logo in the header goes, and the link's accessible name. The name
   * includes "Suomen Judoliitto", the text shown in the logo (WCAG 2.5.3).
   */
  home: { href: string; label: string };
  /** Accessible name of the main navigation, e.g. "Päävalikko". */
  navLabel: string;
  /** Says what the whole site is, above the header of every page: a test site. */
  siteNotice?: { title: string; text: string } | undefined;
  /** Footer text next to the logo, naming the site and the organisation. */
  footer?: ReactNode;
  /** Footer text at the far end on the web, below on the phone. */
  footerNote?: ReactNode;
  children: ReactNode;
}

/** Where Back goes: an arrow in the phone header, and a link above the title on the web. */
export interface PageBack {
  href: string;
  /** History state for that page, e.g. which of the reader's choices to put back. */
  state?: unknown;
  /** The name of the page it goes to, e.g. "Omat": the web link's text. */
  label: string;
  /** The phone arrow's accessible name, which says where it goes, e.g. "Takaisin: Omat". */
  arrowLabel: string;
  /** The page draws its own way back on the web, e.g. a breadcrumb: no second link there. */
  arrowOnly?: boolean;
}

/** The site's navigation, drawn by PageShell from one list of links (design-system.md §5.3). */
interface NavigationProps {
  /** The app's one list of links, in the order shown. */
  links: readonly NavigationLink[];
  /** The part of the site this page belongs to: the active item (Q110). */
  section: NavigationSection;
  /**
   * The page's address as the links give it. The header link, Valikko row and menu item with
   * this address is marked as the current page.
   */
  currentHref?: string;
  /** Left out where nobody can sign in: no account button, sign-in or sign-out. */
  session?: NavigationSession;
  language?: NavigationLanguage;
  labels: NavigationLabels;
  /** The number waiting in the administration, with a label that names it from Valikko. */
  adminCount?: (CountBadgeProps & { menuLabel: string }) | undefined;
  /** Shared tabs for the section, above its Back link and page content. */
  subNavigation?: ReactNode;
  /** On subpages: the link to the page above (BR-UI-014). */
  back?: PageBack;
  /**
   * False on a page with no bottom bar: the video page, or a task with its own action bar. The
   * phone header then has the Valikko button (BR-UI-011).
   */
  bottomNav?: boolean;
}

export type PageShellProps = PageShellBaseProps & NavigationProps;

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

// Only a signed-in reader has it. Until its code is here, its room in the header is empty, as it
// is until the session is restored.
const accountMenu = lazyPart(async () => (await import("./AccountMenu.tsx")).AccountMenu);

const CONTAINER =
  "mx-auto flex min-h-14 max-w-page flex-wrap items-center gap-x-6 px-4 lg:min-h-18 lg:px-10 lg:max-xl:gap-x-4";

/** The web header's links, Haku, language and account (§5.3). The same signed in and out. */
function WebNavigation(props: NavigationProps & { navLabel: string }) {
  const { links, section, currentHref, session, language, labels, navLabel, adminCount } = props;
  const AccountMenu = useLazyPart(accountMenu, session?.state === "signedIn");
  // The header is the same for every visitor, so the cached page is right for all. Only the
  // administration is added once the session is known, last, so that no other link moves.
  const everyone = visibleLinks(links, undefined);
  const inHeader = [
    ...everyone.filter((link) => link.section !== "search" && link.section !== "admin"),
    ...visibleLinks(links, session).filter((link) => link.section === "admin"),
  ];
  const search = everyone.find((link) => link.section === "search" && link.main);
  const exact = inHeader.some((link) => link.href === currentHref);
  const current = (link: NavigationLink) => {
    if (link.href === currentHref) return { "aria-current": "page" as const };
    // A page below the section's own page, e.g. a competition under Kilpailut.
    if (!exact && (link.main || link.section === "admin") && link.section === section) {
      return { "aria-current": "true" as const };
    }
    return {};
  };

  return (
    <>
      <nav aria-label={navLabel} className="hidden items-stretch self-stretch lg:flex">
        {inHeader.map((link) => (
          <Link key={link.href} variant="nav" href={link.href} {...current(link)}>
            {link.label}
            {link.section === "admin" && adminCount && adminCount.count > 0 && (
              // At the narrow end the tabs leave less room before Haku.
              <span className="absolute top-1/2 left-full -ml-3 -translate-y-1/2 max-xl:top-1 max-xl:-ml-8 max-xl:translate-y-0">
                <CountBadge {...adminCount} variant="onNavy" />
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="ml-auto hidden flex-1 items-center justify-end gap-2 lg:flex">
        {search && (
          <Link
            variant="headerAction"
            href={search.href}
            {...(section === "search" ? { "aria-current": "page" as const } : {})}
          >
            <Search aria-hidden="true" className="size-5" />
            {search.label}
          </Link>
        )}
        {language && (
          <Link
            variant="header"
            href={language.other.href}
            lang={language.other.lang}
            hrefLang={language.other.lang}
          >
            {language.other.short}
            <span className="sr-only"> – {language.other.switchLabel}</span>
          </Link>
        )}
        {/* The width doesn't depend on what is in it, so nothing moves when the session is
            restored: the account button's full width, or the room the tabs leave. */}
        {session && (
          <div className="@container flex max-w-account min-w-20 flex-1 justify-end">
            {session.state === "signedIn" ? (
              AccountMenu && (
                <AccountMenu
                  links={links}
                  currentHref={currentHref}
                  session={session}
                  labels={labels}
                />
              )
            ) : (
              <Link variant="accent" href={session.signInHref}>
                <span className="unskew-control">{labels.signIn}</span>
              </Link>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The page frame of every screen: skip link, header, main content, footer and navigation
 * (design-system.md §5, §5.3; prototype header and footer). Phone: 56 px header, 16 px sides
 * and the bottom bar; web: 72 px header, 40 px gutters and 1240 px max width (§4.3).
 */
export function PageShell(props: PageShellProps) {
  const { skipLinkLabel, home, navLabel, siteNotice, footer, footerNote, children } = props;
  // Where Valikko was opened from: from the header, the bar is hidden.
  const [menu, setMenu] = useState<"bar" | "header" | null>(null);
  const hasBar = props.bottomNav !== false;
  const { back } = props;
  const adminCount = visibleLinks(props.links, props.session).some(
    (link) => link.section === "admin",
  )
    ? props.adminCount
    : undefined;
  const menuCount =
    adminCount && adminCount.count > 0
      ? { count: adminCount.count, label: adminCount.menuLabel }
      : undefined;

  return (
    <div
      className={cx(
        "flex min-h-dvh flex-col bg-bg text-ink",
        hasBar && "max-lg:tall:pb-bottom-nav",
      )}
    >
      {/* A plain fragment link, so focus moves to <main> without client routing. */}
      <a
        href="#main"
        className="sr-only z-10 bg-bg px-4 py-3 font-semibold text-navy-600 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {skipLinkLabel}
      </a>
      {siteNotice && (
        <aside aria-label={siteNotice.title} className="bg-warning-bg text-warning-notice">
          <p className="mx-auto max-w-page px-4 py-2 text-meta lg:px-10">
            <strong>{siteNotice.title}</strong> {siteNotice.text}
          </p>
        </aside>
      )}
      <header data-surface="navy" className="bg-navy-600 text-on-navy">
        <div className={CONTAINER}>
          {back && (
            <div className="-mr-4 -ml-3 flex lg:hidden">
              <Link
                variant="header"
                href={back.href}
                aria-label={back.arrowLabel}
                routerOptions={{ state: back.state }}
              >
                <ChevronLeft aria-hidden="true" className="size-6" />
              </Link>
            </div>
          )}
          {/* Pulls back the link's padding, so the logo starts at the gutter. */}
          <div className="-mx-2 flex">
            <Link href={home.href} variant="header" aria-label={home.label}>
              <Logo className="h-6 w-auto lg:h-8" />
            </Link>
          </div>
          <AriaButton
            {...(menuCount && { "aria-label": `${props.labels.menu}, ${menuCount.label}` })}
            aria-haspopup="dialog"
            aria-expanded={menu === "header"}
            onPress={() => {
              setMenu("header");
            }}
            className={cx(
              "relative -mr-3 ml-auto min-h-11 cursor-pointer items-center gap-2 rounded-sm px-3 font-bold data-hovered:bg-navy-800 lg:hidden",
              // With the bar, only where the window is too low for it.
              hasBar ? "hidden max-lg:short:inline-flex" : "inline-flex",
            )}
          >
            {adminCount ? (
              <span className="inline-flex w-8 shrink-0 items-center justify-center">
                {menuCount ? (
                  <CountBadge {...menuCount} variant="onNavy" />
                ) : (
                  <Menu aria-hidden="true" className="size-5" />
                )}
              </span>
            ) : (
              <Menu aria-hidden="true" className="size-5" />
            )}
            {props.labels.menu}
          </AriaButton>
          <WebNavigation {...props} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-hidden">
        {props.subNavigation}
        {back && !back.arrowOnly && (
          // Takes back most of the page's top padding, so the title follows the link closely.
          <div className="mx-auto -mb-8 hidden max-w-page px-4 pt-5 lg:flex lg:px-10">
            <div className="relative -ml-1 flex min-w-0">
              <Link variant="back" href={back.href} routerOptions={{ state: back.state }}>
                <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
                {back.label}
              </Link>
            </div>
          </div>
        )}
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
      {hasBar && (
        <BottomNav
          label={navLabel}
          links={props.links}
          section={props.section}
          menuLabel={props.labels.menu}
          menuCount={menuCount}
          isMenuOpen={menu !== null}
          onMenuPress={() => {
            setMenu("bar");
          }}
        />
      )}
      <ValikkoSheet
        isOpen={menu !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setMenu(null);
        }}
        links={props.links}
        currentHref={props.currentHref}
        section={props.section}
        session={props.session}
        language={props.language}
        labels={props.labels}
        adminCount={adminCount}
        includeBarLinks={menu === "header"}
      />
    </div>
  );
}

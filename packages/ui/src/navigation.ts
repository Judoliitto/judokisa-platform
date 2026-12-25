// The navigation's data (design-system.md §5.3, BR-UI-012): the app keeps one list of links,
// and PageShell draws it as the bottom bar, Valikko, the web header and the account menu.

/** The part of the site a page belongs to. It decides the active item (Q110). */
export type NavigationSection = "competitions" | "search" | "personal";

export interface NavigationLink {
  /** From the message catalogue. */
  label: string;
  href: string;
  /**
   * competitions: a public link. In Valikko's first group and, for `who: "everyone"`, the web
   * header. search: Haku. personal: in the signed-in person's group of Valikko and the account
   * menu; with `who: "everyone"` (Omat) also in the web header. tasks: under "Tehtävät", after
   * the competitions themselves ("Kaikki tehtävät").
   */
  section: NavigationSection | "tasks";
  /** signedIn: left out until somebody is signed in. */
  who: "everyone" | "signedIn";
  /**
   * The section's own page: one of the bottom bar's three links, Kilpailut, Haku and Omat. At
   * most one per section, always `who: "everyone"`, so the bar is the same for every visitor.
   * Valikko lists these only when it is opened from the header, and the account menu never.
   */
  main?: boolean;
}

/** A competition the signed-in person is staff of, listed under "Tehtävät". */
export interface NavigationTask {
  label: string;
  href: string;
  /** The role and state, e.g. "Kilpailunjohtaja · luonnos". */
  detail: string;
}

/**
 * Who is using the page. A server-rendered page is `signedOut`; the app changes it once the
 * session is restored in the browser.
 */
export type NavigationSession =
  | {
      state: "signedOut";
      signInHref: string;
      /** "Luo tili" in Valikko; left out when accounts can't be created. */
      createAccountHref?: string;
    }
  | {
      state: "signedIn";
      /** The person's name. */
      name: string;
      /** Shown under the name in the account menu, e.g. "Kilpailunjohtaja". */
      role?: string;
      /** The profile picture's address on our own origin. */
      picture?: string;
      tasks?: readonly NavigationTask[];
      onSignOut: () => void;
    };

export interface NavigationLanguage {
  /** The page's language, e.g. { lang: "fi", label: "Suomi" }. */
  current: { lang: string; label: string };
  /** The other one, and the same page in it. */
  other: {
    lang: string;
    /** In Valikko, e.g. "English". */
    label: string;
    /** In the web header, e.g. "EN". */
    short: string;
    /** Read after `short`, e.g. "In English". */
    switchLabel: string;
    href: string;
  };
}

export interface NavigationLabels {
  /** "Valikko": the bar's and header's button, and the sheet's title. */
  menu: string;
  /** e.g. "Sulje valikko". */
  closeMenu: string;
  /** "Tehtävät". */
  tasks: string;
  /** "Kieli". */
  language: string;
  /** "Kirjaudu". */
  signIn: string;
  /** "Luo tili". */
  createAccount: string;
  /** "Kirjaudu ulos". */
  signOut: string;
}

/** The links this visitor sees. */
export function visibleLinks(
  links: readonly NavigationLink[],
  session: NavigationSession | undefined,
): NavigationLink[] {
  return links.filter((link) => link.who === "everyone" || session?.state === "signedIn");
}

// The site's one list of links (design-system.md §5.3, BR-UI-012) and what each page tells the
// page frame about itself. PageShell draws the list as the bottom bar, Valikko, the web header
// and the account menu: a feature adds its link here, never to the bar.
import type { NavigationLink, NavigationSection, NavigationTask } from "@judokisa/ui";
import { pathInLocale, type Locale } from "../i18n/locale.ts";
import { myPeoplePath } from "./my-people.ts";
import { myRegistrationsPath } from "./my-registrations.ts";
import { myCompetitionsPath, type CompetitionStatus, type StaffRole } from "./manage.ts";

/** A route module's `handle`: the page's section (Q110) and how the frame shows it. */
export interface PageHandle {
  section?: NavigationSection;
  /** A catalogue page that draws the page frame itself: AppShell draws none around it. */
  ownFrame?: boolean;
  /** False on the video page and where a task has its own action bar (BR-UI-011). */
  bottomNav?: boolean;
  /** On subpages: the page above, where Back goes (BR-UI-014). Nothing where there is none. */
  back?: (context: BackContext) => BackTarget | undefined;
  /**
   * On a list whose rows lead to a page with `returnsToList`: the name that page's Back gives it.
   */
  listName?: (context: ListContext) => BackTarget["name"];
  /** Back leads to the list the page was opened from, when it was; otherwise to `back`. */
  returnsToList?: boolean;
  /** The page draws its own way back on the web, a breadcrumb: Back stays in the phone header. */
  ownBackLink?: boolean;
}

export interface BackContext {
  locale: Locale;
  params: Readonly<Record<string, string | undefined>>;
  matches: readonly { loaderData?: unknown }[];
  /** False also until the session is known. */
  signedIn: boolean;
}

export type ListContext = BackContext & {
  /** The word for an open weight class, for the name of a class. */
  openWeight: string;
};

export interface BackTarget {
  href: string;
  /** The message with the page's name, or a name from the page's data. */
  name: BackName | { text: string };
}

export type BackName =
  | "admin.requests.title"
  | "admin.users.title"
  | "common.competition"
  | "competition.tabs.competitors"
  | "competitionResults.heading"
  | "privateRecord.title"
  | "manage.shell.heading"
  | "myPeople.title"
  | "myRegistrations.title"
  | "nav.competitions"
  | "nav.search"
  | "omat.title"
  | "profile.title"
  | "resultsClass.back";

/** Back from a page under a competition: the competition, by name once it has loaded. */
export function competitionBack({ locale, params, matches }: BackContext): BackTarget {
  const name = matches
    .map((match) => match.loaderData as { competition?: { name?: string } } | undefined)
    .find((data) => data?.competition?.name)?.competition?.name;
  return {
    href: pathInLocale(`/kilpailut/${params["slug"] ?? ""}`, locale),
    name: name ? { text: name } : "common.competition",
  };
}

/**
 * What the matched routes say together; a child route overrides its layout. A page that says
 * nothing, the error page included, is a public one.
 */
export function pageHandle(matches: readonly { handle?: unknown }[]) {
  const merged: PageHandle = {};
  for (const match of matches) Object.assign(merged, match.handle as PageHandle | undefined);
  return { ...merged, section: merged.section ?? ("competitions" as const) };
}

export function homePath(locale: Locale): string {
  return pathInLocale("/", locale);
}
export function searchPath(locale: Locale): string {
  return pathInLocale("/haku", locale);
}
export function omatPath(locale: Locale): string {
  return pathInLocale("/omat", locale);
}
/** A person's profile; without an ID, the user's own. */
export function profilePath(locale: Locale, personId?: string): string {
  return pathInLocale(personId ? `/omat/henkilot/${personId}` : "/omat/tiedot", locale);
}
/** The part of the profile where the public page is hidden and shown. */
export const VISIBILITY_SECTION = "nakyvyys";
export function visibilityPath(locale: Locale, personId?: string): string {
  return `${profilePath(locale, personId)}#${VISIBILITY_SECTION}`;
}
export function whoCanActPath(locale: Locale, personId?: string): string {
  const base = personId ? `/omat/henkilot/${personId}` : "/omat";
  return pathInLocale(`${base}/kuka-voi-toimia`, locale);
}
/** A person's private record; without an ID, the user's own. */
export function recordPath(locale: Locale, personId?: string): string {
  const base = personId ? `/omat/henkilot/${personId}` : "/omat";
  return pathInLocale(`${base}/historia`, locale);
}
/** A competitor's public page. */
export function competitorPath(locale: Locale, personId: string): string {
  return pathInLocale(`/kilpailijat/${personId}`, locale);
}
/** The administration's front page, the people (features/admin.md §5). */
export function adminPath(locale: Locale): string {
  return pathInLocale("/yllapito", locale);
}
/** Guardian requests that wait for an Administrator. */
export function adminRequestsPath(locale: Locale): string {
  return `${adminPath(locale)}/pyynnot`;
}
/** A person's page for Administrators. */
export function adminPersonPath(locale: Locale, personId: string): string {
  return `${adminPath(locale)}/henkilot/${personId}`;
}
/** Where a competition's roles are given and removed. */
export function competitionStaffPath(locale: Locale, competitionId: string): string {
  return `${myCompetitionsPath(locale)}/${competitionId}/henkilosto`;
}
/**
 * Whether the user may open a page of the administration (BR-ADM-017), by the roles of `/me`. In
 * slice 9a that is Administrators. It only hides what would be refused: the backend decides.
 */
export function mayAdminister(roles: readonly string[]): boolean {
  return roles.includes("administrator");
}
export function accountPath(locale: Locale): string {
  return pathInLocale("/kirjaudu", locale);
}

export type NavigationLabel =
  | "competitions"
  | "clubs"
  | "search"
  | "omat"
  | "registrations"
  | "people"
  | "profile"
  | "allTasks"
  | "admin";

/** The links in the order shown. `manages`: the user may manage some competition (Q101). */
export function navigationLinks(
  locale: Locale,
  label: (key: NavigationLabel) => string,
  { manages }: { manages: boolean },
): NavigationLink[] {
  const link = (
    key: NavigationLabel,
    href: string,
    section: NavigationLink["section"],
    who: NavigationLink["who"],
    main = false,
  ): NavigationLink => ({
    label: label(key),
    href,
    section,
    who,
    ...(main ? { main } : {}),
  });
  return [
    link("competitions", homePath(locale), "competitions", "everyone", true),
    link("clubs", pathInLocale("/seurat", locale), "competitions", "everyone"),
    link("search", searchPath(locale), "search", "everyone", true),
    link("omat", omatPath(locale), "personal", "everyone", true),
    // The pages used most; "Kuka voi toimia puolestani" and the account page are reached from
    // Omat (Q144).
    link("registrations", myRegistrationsPath(locale), "personal", "signedIn"),
    link("people", myPeoplePath(locale), "personal", "signedIn"),
    link("profile", profilePath(locale), "personal", "signedIn"),
    link("admin", adminPath(locale), "admin", "administrators"),
    ...(manages ? [link("allTasks", myCompetitionsPath(locale), "tasks", "signedIn")] : []),
  ];
}

/** A competition the user is staff of, under "Tehtävät": the roles and an unusual state. */
export function staffTask(
  competition: { id: string; name: string; status: CompetitionStatus; roles: StaffRole[] },
  locale: Locale,
  texts: { role: (role: StaffRole) => string; status: (status: CompetitionStatus) => string },
): NavigationTask {
  const state =
    competition.status === "published" ? [] : [texts.status(competition.status).toLowerCase()];
  return {
    label: competition.name,
    href: `${myCompetitionsPath(locale)}/${competition.id}`,
    detail: [...competition.roles.map(texts.role), ...state].join(" · "),
  };
}

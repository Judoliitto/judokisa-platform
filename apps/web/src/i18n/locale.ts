// The UI language is part of the address: Finnish at "/", English under "/en".
// Public HTML must be the same for every visitor of a URL so CloudFront can cache
// it (ADR-0007), so the language is never read from a cookie or Accept-Language.
import en from "./messages/en.json" with { type: "json" };
import fi from "./messages/fi.json" with { type: "json" };

export const LOCALES = ["fi", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fi";

/** Every date and time in the UI is shown in Finnish time (ux-brief.md §3). */
export const TIME_ZONE = "Europe/Helsinki";

export const MESSAGES = { fi, en } satisfies Record<Locale, typeof fi>;

/** The English pages' path prefix; Finnish, the default, has none. */
const PREFIX: Record<Locale, string> = { fi: "", en: "/en" };

export function isLocale(value: string | undefined): value is Locale {
  return (LOCALES as readonly (string | undefined)[]).includes(value);
}

/** The language of a path: English if it starts with /en, otherwise Finnish. */
export function localeFromPath(pathname: string): Locale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : DEFAULT_LOCALE;
}

/** The same page in another language, e.g. "/en/x" → "/x" for Finnish. */
export function pathInLocale(pathname: string, locale: Locale): string {
  const current = localeFromPath(pathname);
  const rest = pathname.slice(PREFIX[current].length) || "/";
  const path = PREFIX[locale] + (rest === "/" && PREFIX[locale] ? "" : rest);
  return path || "/";
}

/** The language switch's address: the same page and query in another language. */
export function languageSwitchHref(
  { pathname, search }: { pathname: string; search: string },
  locale: Locale,
): string {
  return pathInLocale(pathname, locale) + search;
}

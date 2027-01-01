// The texts of one language are in four files (messages/), so that a page loads only what it can
// show: "base" everywhere, and the others on their own pages. text-groups.test.ts checks that
// every page's components find their texts.
import { pathInLocale } from "./locale.ts";

export const TEXT_GROUPS = ["base", "manage", "admin", "devUi"] as const;
export type TextGroup = (typeof TEXT_GROUPS)[number];

/** The pages that need more than the base texts, by their Finnish address. */
const PAGES: readonly (readonly [RegExp, readonly TextGroup[]])[] = [
  // Omat shows the tasks of the competitions that the user manages.
  [/^\/omat\/?$/, ["manage"]],
  [/^\/hallinta(\/|$)/, ["manage"]],
  [/^\/yllapito(\/|$)/, ["admin"]],
  // The component catalogue shows components of all kinds.
  [/^\/_dev\/ui(\/|$)/, ["manage", "admin", "devUi"]],
];

/** The groups of texts that the page at an address needs. */
export function textGroups(pathname: string): TextGroup[] {
  // As the router does: it ignores the case and the encoding of an address.
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // A broken address is not a page of any group.
  }
  const path = pathInLocale(decoded.toLowerCase(), "fi");
  return ["base", ...PAGES.flatMap(([pattern, groups]) => (pattern.test(path) ? groups : []))];
}

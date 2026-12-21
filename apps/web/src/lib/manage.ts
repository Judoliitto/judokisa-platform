// What the management pages show and how they read the API's answers (ux-brief.md F8,
// features/competitions.md §5). Pure functions, so they can be tested without rendering.
import type { components } from "@judokisa/api-client";
import type { CompetitionCardProps, StatusTone } from "@judokisa/ui";
import type { Locale } from "../i18n/locale.ts";
import { pathInLocale } from "../i18n/locale.ts";
import { dateBlockParts, formatDateRange } from "./dates.ts";

export type ManagedCompetition = components["schemas"]["ManagedCompetition"];
export type ManagedSummary = components["schemas"]["ManagedCompetitionSummary"];
export type CompetitionStatus = components["schemas"]["CompetitionStatus"];
export type StaffRole = components["schemas"]["StaffRole"];
export type FieldIssue = components["schemas"]["FieldIssue"];

export const MANAGE_TABS = ["settings", "categories", "extraFields", "staff", "video"] as const;
export type ManageTab = (typeof MANAGE_TABS)[number];
const TAB_PATHS: Record<ManageTab, string> = {
  settings: "",
  categories: "/sarjat",
  extraFields: "/lisakentat",
  staff: "/henkilosto",
  video: "/video",
};

/** `/hallinta/kilpailut`: the competitions the user manages. */
export function myCompetitionsPath(locale: Locale): string {
  return pathInLocale("/hallinta/kilpailut", locale);
}

export function manageCompetitionPath(id: string, locale: Locale, tab: ManageTab = "settings") {
  return `${myCompetitionsPath(locale)}/${encodeURIComponent(id)}${TAB_PATHS[tab]}`;
}

export const STATUS_TONE: Record<CompetitionStatus, StatusTone> = {
  draft: "neutral",
  published: "success",
  cancelled: "error",
  completed: "neutral",
};

export interface ManagedCardTexts {
  month(number: number): string;
  level(code: string): string;
  status(status: CompetitionStatus): string;
  role(role: StaffRole): string;
  missing(count: number): string;
}

export function managedCard(
  item: ManagedSummary,
  locale: Locale,
  texts: ManagedCardTexts,
  extra: { roles?: readonly StaffRole[]; missing?: number },
  past: boolean,
): CompetitionCardProps {
  const block = dateBlockParts(item.startsOn, item.endsOn);
  const month =
    block.startMonth === block.endMonth
      ? texts.month(block.startMonth)
      : `${texts.month(block.startMonth)}–${texts.month(block.endMonth)}`;
  const cancelled = item.status === "cancelled";
  const details = [
    formatDateRange(item.startsOn, item.endsOn, locale),
    item.city,
    texts.level(item.level),
    ...(extra.roles ?? []).map((role) => texts.role(role)),
  ].filter((part): part is string => Boolean(part));
  return {
    href: manageCompetitionPath(item.id, locale),
    name: item.name,
    details: details.join(" · "),
    dateBlock: { day: block.day, month, tone: cancelled || past ? "muted" : "navy" },
    status: { tone: STATUS_TONE[item.status], label: texts.status(item.status) },
    ...(extra.missing ? { warning: texts.missing(extra.missing) } : {}),
    cancelled,
  };
}

/** What happened to an edit sent with `If-Match` (api/conventions.md §7). */
export type SaveResult =
  | { outcome: "saved" }
  /** 412: someone else saved first. Nothing changed; reload and try again (AC-API-002). */
  | { outcome: "conflict" }
  | { outcome: "invalid"; issues: FieldIssue[] }
  /** 403 or 404: the caller may not do this. */
  | { outcome: "denied" }
  /** 409 and anything else; `code` is the problem's code, when there is one. */
  | { outcome: "failed"; code?: string };

export function saveResult(response: { ok: boolean; status: number }, problem?: unknown) {
  if (response.ok) return { outcome: "saved" } satisfies SaveResult;
  const { code, errors } = (problem ?? {}) as { code?: string; errors?: FieldIssue[] };
  if (response.status === 412) return { outcome: "conflict" } satisfies SaveResult;
  if (response.status === 422) {
    return { outcome: "invalid", issues: errors ?? [] } satisfies SaveResult;
  }
  if (response.status === 403 || response.status === 404) {
    return { outcome: "denied" } satisfies SaveResult;
  }
  return { outcome: "failed", ...(code ? { code } : {}) } satisfies SaveResult;
}

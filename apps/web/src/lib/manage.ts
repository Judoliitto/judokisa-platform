// What the management pages show and how they read the API's answers (ux-brief.md F8,
// features/competitions.md §5). Pure functions, so they can be tested without rendering.
import type { components } from "@judokisa/api-client";
import type { CompetitionCardProps, StatusTone } from "@judokisa/ui";
import type { Locale } from "../i18n/locale.ts";
import { pathInLocale } from "../i18n/locale.ts";
import { dateBlockParts, formatDateRange } from "./dates.ts";
import type { StaffMember } from "./staff.ts";

export type ManagedCompetition = components["schemas"]["ManagedCompetition"];
export type ManagedSummary = components["schemas"]["ManagedCompetitionSummary"];
export type CompetitionStatus = components["schemas"]["CompetitionStatus"];
export type StaffRole = components["schemas"]["StaffRole"];
export type FieldIssue = components["schemas"]["FieldIssue"];

export const MANAGE_TABS = [
  "settings",
  "categories",
  "extraFields",
  "competitors",
  "staff",
  "video",
] as const;
export type ManageTab = (typeof MANAGE_TABS)[number];
const TAB_PATHS: Record<ManageTab, string> = {
  settings: "",
  categories: "/sarjat",
  extraFields: "/lisakentat",
  competitors: "/kilpailijat",
  staff: "/henkilosto",
  video: "/video",
};

/**
 * What the caller may do with a competition's entries, to show or leave out the tab and its
 * actions (BR-REG-101, BR-REG-103). The API checks the permission itself on every request.
 */
export function entryRights(
  roles: readonly string[],
  staffRoles: readonly string[],
): "manage" | "read" | "none" {
  if (roles.includes("administrator") || staffRoles.includes("competition_manager")) {
    return "manage";
  }
  return staffRoles.includes("competition_responsible") ? "read" : "none";
}

/**
 * The competition's staff list, or "failed" when the read got no answer to judge the caller's
 * rights by. Not the caller's to manage is an answer (404, BR-CMP-001): an empty list.
 */
export async function readStaff(
  request: () => Promise<{
    data?: { items: readonly StaffMember[] } | undefined;
    response: Response;
  }>,
): Promise<readonly StaffMember[] | "failed"> {
  try {
    const { data, response } = await request();
    if (data) return data.items;
    return [400, 403, 404].includes(response.status) ? [] : "failed";
  } catch {
    return "failed";
  }
}

/**
 * `entryRights` of the signed-in account, from the staff list as far as it is read: null while it
 * is being read, and "failed" when it couldn't be. An Administrator needs no list.
 */
export function entryRightsFrom(
  account: { accountId: string; roles: readonly string[] } | undefined,
  staff: readonly StaffMember[] | "failed" | null,
): ReturnType<typeof entryRights> | "failed" | null {
  const roles = account?.roles ?? [];
  if (roles.includes("administrator")) return "manage";
  if (staff === null || staff === "failed") return staff;
  return entryRights(
    roles,
    staff.filter((member) => member.accountId === account?.accountId).map(({ role }) => role),
  );
}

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

/**
 * Which create operations the account may use (BR-CMP-006), to show or leave out the form's
 * choices. The API checks the permission itself on every request.
 */
export function mayCreate(roles: readonly string[]): { other: boolean; kv: boolean } {
  const other = roles.includes("administrator");
  return { other, kv: other || roles.includes("commission") };
}

/**
 * The address a competition of this name gets, before any number for a taken one (BR-CMP-015).
 * Empty when there is none to promise: no letters, or the reserved `kv`.
 */
export function slugPreview(name: string): string {
  const slug = name
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äå]/g, "a")
    .replace(/ö/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug === "kv" ? "" : slug;
}

export interface CreateDraft {
  name: string;
  level: string;
  startsOn: string;
  endsOn: string;
}
export type CreateField = keyof CreateDraft;
export type CreateErrorCode =
  "required" | "too_long" | "invalid_value" | "invalid_date" | "date_order";
export type CreateErrors = Partial<Record<CreateField, CreateErrorCode>>;

/** The form's own checks, the same as the API's (BR-CMP-008, BR-CMP-009). */
export function createErrors(
  draft: { name: string; level: string; starts: string; ends: string },
  parse: (text: string) => string | null | undefined,
): CreateErrors {
  const errors: CreateErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "required";
  else if (Array.from(name).length > 200) errors.name = "too_long";
  if (!draft.level) errors.level = "required";
  const dates = { startsOn: draft.starts.trim(), endsOn: draft.ends.trim() };
  for (const field of ["startsOn", "endsOn"] as const) {
    if (!dates[field]) errors[field] = "required";
    else if (!parse(dates[field])) errors[field] = "invalid_date";
  }
  const [start, end] = [parse(dates.startsOn), parse(dates.endsOn)];
  if (start && end && start > end) errors.endsOn = "date_order";
  return errors;
}

const CREATE_CODES: readonly string[] = [
  "required",
  "too_long",
  "invalid_value",
  "invalid_date",
  "date_order",
];

/** The API's field errors (422) on the form's fields. */
export function createIssues(issues: readonly FieldIssue[]): CreateErrors {
  const errors: CreateErrors = {};
  for (const { pointer, code } of issues) {
    const field = pointer.slice(1);
    if (field !== "name" && field !== "level" && field !== "startsOn" && field !== "endsOn") {
      continue;
    }
    errors[field] = CREATE_CODES.includes(code) ? (code as CreateErrorCode) : "invalid_value";
  }
  // A wrong order is one mistake: it is shown on the end date.
  if (errors.startsOn === "date_order") delete errors.startsOn;
  return errors;
}

/** A date plus days, "yyyy-mm-dd" (calendar days, no time zone). */
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const at = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return at.toISOString().slice(0, 10);
}

/** "2026-11-22" → "22.11.2026". */
export function dayText(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${String(day)}.${String(month)}.${String(year)}`;
}

/** What the status panel offers a competition on `today`, in Finnish time (BR-CMP-020 to 022). */
export function statusActions(
  competition: { status: CompetitionStatus; endsOn: string; setupChecklist: readonly string[] },
  today: string,
) {
  const { status, endsOn, setupChecklist } = competition;
  return {
    publish: status === "draft",
    canPublish: status === "draft" && setupChecklist.length === 0,
    cancel: status === "draft" || status === "published",
    complete: status === "published" && today >= endsOn,
    /** Shown instead of the Complete button before the competition ends. */
    completeFrom: status === "published" && today < endsOn ? endsOn : null,
    /** The day the daily job completes a published competition (BR-CMP-022). */
    autoCompletes: addDays(endsOn, 7),
  };
}

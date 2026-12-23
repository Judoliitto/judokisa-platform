// The public competitor list as rows of one table (features/registration.md §5, BR-REG-024):
// what each row is, the default order of category, weight class and last name, and how each
// column compares. Server and browser must give the same order, so names are compared as
// Finnish in both.
import type { components } from "@judokisa/api-client";

type List = components["schemas"]["PublicCompetitorList"];
export type Participant =
  List["categories"][number]["weightClasses"][number]["competitors"][number]["participants"][number];

/** One registered entry: a person, or the two of a kata pair, or a team. */
export interface CompetitorRow {
  id: string;
  categoryId: string;
  /** The category's place in the display order. */
  categoryOrder: number;
  categoryCode: string;
  /** Null for kata and team. */
  weightClass: string | null;
  participants: Participant[];
}

export function competitorRows(list: List): CompetitorRow[] {
  const rows = list.categories.flatMap((category, categoryOrder) =>
    category.weightClasses.flatMap(({ weightClass, competitors }) =>
      competitors.map(({ participants }, index) => ({
        id: `${category.categoryId}/${weightClass ?? ""}/${String(index)}`,
        categoryId: category.categoryId,
        categoryOrder,
        categoryCode: category.code,
        weightClass,
        participants,
      })),
    ),
  );
  return rows.sort(byDefault);
}

const collator = new Intl.Collator("fi");
const compareText = (a: string, b: string) => collator.compare(a, b);

/** "-66" before "-73", then "+100", then the open class; a category without classes first. */
export function weightOrder(weightClass: string | null): number {
  if (weightClass === null) return -1;
  if (weightClass === "open") return 100_000;
  const weight = Number(weightClass.slice(1));
  return weightClass.startsWith("+") ? 1000 + weight : weight;
}

/** 6. kyu first, then up to 10. dan; no grade before them all. */
export function gradeOrder(grade: string | null | undefined): number {
  const match = /^(kyu|dan)(\d+)$/.exec(grade ?? "");
  if (!match) return -100;
  return match[1] === "kyu" ? -Number(match[2]) : Number(match[2]);
}

/** The clubs at registration, each once. */
export function clubNames({ participants }: CompetitorRow): string[] {
  return [...new Set(participants.flatMap(({ club }) => (club ? [club.name] : [])))];
}

export function byName(a: CompetitorRow, b: CompetitorRow): number {
  const [first, second] = [a.participants[0], b.participants[0]];
  return (
    compareText(first?.lastName ?? "", second?.lastName ?? "") ||
    compareText(first?.firstName ?? "", second?.firstName ?? "")
  );
}

export const byClub = (a: CompetitorRow, b: CompetitorRow) =>
  compareText(clubNames(a)[0] ?? "", clubNames(b)[0] ?? "");

export const byNationality = (a: CompetitorRow, b: CompetitorRow) =>
  compareText(a.participants[0]?.nationality ?? "", b.participants[0]?.nationality ?? "");

export const byGrade = (a: CompetitorRow, b: CompetitorRow) =>
  gradeOrder(a.participants[0]?.grade) - gradeOrder(b.participants[0]?.grade);

export const byBirthYear = (a: CompetitorRow, b: CompetitorRow) =>
  (a.participants[0]?.birthYear ?? 0) - (b.participants[0]?.birthYear ?? 0);

export const byCategory = (a: CompetitorRow, b: CompetitorRow) =>
  a.categoryOrder - b.categoryOrder || weightOrder(a.weightClass) - weightOrder(b.weightClass);

export function byDefault(a: CompetitorRow, b: CompetitorRow): number {
  return byCategory(a, b) || byName(a, b);
}

/** What the name search looks in: every participant's last and first name. */
export function searchText({ participants }: CompetitorRow): string {
  return participants.map(({ firstName, lastName }) => `${lastName} ${firstName}`).join(" ");
}

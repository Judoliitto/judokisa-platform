// The public competitor list (features/registration.md §4 listPublicCompetitors, BR-REG-024,
// BR-REG-016). Anyone may read it, so the queries select only what it shows and the answer is
// built field by field: a new column can't reach it (authorization.md §8, Public view). The only person
// ID that can be in it is publicPageId, of someone with a public page (BR-REC-012).
import { competitionKey, ltext } from "../competitions/overview.ts";
import { redirectTarget } from "../competitions/slug-repository.ts";
import { publicCondition } from "../competitions/visibility-sql.ts";
import { API_BASE } from "../app.ts";
import { problem } from "../problem.ts";
import { loadPublicPageIds } from "../records/competitor.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";

// Year of birth is public for everyone, minors included, as a working assumption until the privacy
// check (Q130, BR-REG-024). This is the only place it is read: to remove or limit it, change this
// expression. Only the year is selected, so the full date never leaves the database.
const PUBLIC_BIRTH_YEAR = "EXTRACT(YEAR FROM p.date_of_birth)::integer";

export interface CompetitorCategoryRow {
  id: string;
  entry_type: string;
  code: string;
  name_fi: string;
  name_en: string | null;
  registered_count: number;
}

/** One participant of a registered entry. */
export interface CompetitorRow {
  entry_id: string;
  category_id: string;
  person_id: string;
  weight_class: string | null;
  first_name: string;
  last_name: string;
  nationality: string | null;
  grade: string | null;
  birth_year: number | null;
  club_id: string | null;
  club_name: string | null;
}

export interface CompetitorFacts {
  readonly registeredCount: number;
  /** In display order. */
  readonly categories: readonly CompetitorCategoryRow[];
  /** Each category's labels in its order. */
  readonly weightClasses: readonly { category_id: string; label: string }[];
  /** An entry's rows are in the order of its participants. */
  readonly competitors: readonly CompetitorRow[];
  readonly waitlisted: readonly { category_id: string; count: number }[];
  /** Of the competitors in individual categories, those who have a public page. */
  readonly publicPageIds: ReadonlySet<string>;
}

const names = new Intl.Collator("fi");

/** An entry is sorted by its first participant's last and first name. */
function byName([a]: readonly CompetitorRow[], [b]: readonly CompetitorRow[]) {
  return (
    names.compare(a?.last_name ?? "", b?.last_name ?? "") ||
    names.compare(a?.first_name ?? "", b?.first_name ?? "")
  );
}

/** `linked`: the persons whose names link to their public page (BR-REC-012). */
function entries(rows: readonly CompetitorRow[], linked: ReadonlySet<string>) {
  return [...Map.groupBy(rows, (row) => row.entry_id).values()]
    .sort(byName)
    .map((participants) => ({
      participants: participants.map((row) => ({
        firstName: row.first_name,
        lastName: row.last_name,
        nationality: row.nationality ?? "FIN",
        grade: row.grade,
        birthYear: row.birth_year,
        club:
          row.club_id === null || row.club_name === null
            ? null
            : { id: row.club_id, name: row.club_name },
        // Left out, never null, for someone without a page: nothing tells why.
        ...(linked.has(row.person_id) ? { publicPageId: row.person_id } : {}),
      })),
    }));
}

/** The answer: every category, and in it the weight classes that have competitors. */
export function competitorList(facts: CompetitorFacts) {
  const byCategory = Map.groupBy(facts.competitors, (row) => row.category_id);
  const labels = Map.groupBy(facts.weightClasses, (row) => row.category_id);
  const waitlisted = new Map(facts.waitlisted.map((row) => [row.category_id, row.count]));
  const categories = facts.categories.map((category) => {
    const byWeight = Map.groupBy(byCategory.get(category.id) ?? [], (row) => row.weight_class);
    // The category's order. A class it doesn't list (kata, team) keeps its entries too.
    const order = new Set<string | null>(labels.get(category.id)?.map((row) => row.label));
    for (const weightClass of byWeight.keys()) order.add(weightClass);
    // Kata pairs and teams get no links, also a person who is linked in another category.
    const linked: ReadonlySet<string> =
      category.entry_type === "individual" ? facts.publicPageIds : new Set();
    return {
      categoryId: category.id,
      entryType: category.entry_type,
      code: category.code,
      name: ltext(category.name_fi, category.name_en),
      registeredCount: category.registered_count,
      waitlistedCount: waitlisted.get(category.id) ?? 0,
      weightClasses: [...order].flatMap((weightClass) => {
        const rows = byWeight.get(weightClass);
        return rows ? [{ weightClass, competitors: entries(rows, linked) }] : [];
      }),
    };
  });
  return {
    registeredCount: facts.registeredCount,
    waitlistedCount: categories.reduce((sum, category) => sum + category.waitlistedCount, 0),
    categories,
  };
}

/** The registered counts are the cached ones; waitlisted entries are only counted. */
async function loadFacts(
  db: Database,
  competitionId: string,
  registeredCount: number,
): Promise<CompetitorFacts> {
  const { rows: categories } = await db.query<CompetitorCategoryRow>(
    `SELECT id, entry_type, code, name_fi, name_en, registered_count
       FROM categories
      WHERE competition_id = $1
      ORDER BY position, id`,
    [competitionId],
  );
  const { rows: weightClasses } = await db.query<{ category_id: string; label: string }>(
    `SELECT w.category_id, w.label
       FROM category_weight_classes w
       JOIN categories c ON c.id = w.category_id
      WHERE c.competition_id = $1
      ORDER BY w.position`,
    [competitionId],
  );
  // The club and the grade are those at registration. A hidden public page doesn't hide the name here
  // (privacy-and-data.md §11).
  const { rows: competitors } = await db.query<CompetitorRow>(
    `SELECT e.id AS entry_id, e.category_id, p.id AS person_id, e.weight_class, p.first_name, p.last_name,
            p.nationality, ep.grade_snapshot AS grade, ${PUBLIC_BIRTH_YEAR} AS birth_year,
            c.id AS club_id, c.display_name AS club_name
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons p ON p.id = ep.person_id
       LEFT JOIN clubs c ON c.id = ep.club_id_snapshot
      WHERE e.competition_id = $1 AND e.status = 'registered'
      ORDER BY e.id, ep.position`,
    [competitionId],
  );
  const { rows: waitlisted } = await db.query<{ category_id: string; count: number }>(
    `SELECT category_id, count(*)::integer AS count
       FROM entries
      WHERE competition_id = $1 AND status = 'waitlisted'
      GROUP BY category_id`,
    [competitionId],
  );
  // One query for the whole list, however long (BR-REC-012).
  const individual = new Set(
    categories.filter((category) => category.entry_type === "individual").map(({ id }) => id),
  );
  const linkable = competitors.filter((row) => individual.has(row.category_id));
  const publicPageIds = await loadPublicPageIds(db, [
    ...new Set(linkable.map((row) => row.person_id)),
  ]);
  return { registeredCount, categories, weightClasses, competitors, waitlisted, publicPageIds };
}

export async function listPublicCompetitors({
  params,
  services,
}: RequestContext): Promise<ApiResult> {
  // Not public, cancelled and unknown get the same 404 (BR-CMP-001, BR-CMP-005).
  const key = competitionKey(params["competitionKey"] ?? "");
  if (key === null) throw problem(404, "not_found");
  const { rows } = await services.db.query<{ id: string; registered_count: number }>(
    `SELECT c.id, c.registered_count FROM competitions c
      WHERE c.${key.column} = $1 AND ${publicCondition("c")} AND c.status <> 'cancelled'`,
    [key.value],
  );
  const competition = rows[0];
  if (!competition) {
    const slug = await redirectTarget(services.db, key.value, true);
    if (!slug) throw problem(404, "not_found");
    return {
      status: 308,
      headers: { location: `${API_BASE}/competitions/${slug}/competitors` },
    };
  }
  const facts = await loadFacts(services.db, competition.id, competition.registered_count);
  return { body: competitorList(facts) };
}

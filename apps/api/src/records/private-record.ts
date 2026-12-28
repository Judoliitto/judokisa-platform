// The private competitor record (features/competitor-record.md §4 getCompetitorRecord): what the
// public page shows, and also losses and every match (BR-REC-005). The router decides who gets it
// (BR-REC-006), on every request.
import { authorize, isAdministratorOver, type ResourceFacts } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { recordPersonViewed } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import { loadRegistrants } from "../registration/access.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { ltext } from "../competitions/overview.ts";
import type { CompetitorRecord, CountedMatch } from "./calculate.ts";
import { competitorCondition, loadPublicPageIds } from "./competitor.ts";
import { competitorPage, loadConfirmedClubs, type PublicCompetitor } from "./public-page.ts";
import { loadCompetitorRecord } from "./repository.ts";

const personIdOf = ({ params }: Pick<RequestContext, "params">): string =>
  params["personId"]?.toLowerCase() ?? "";

/** The person, and the clubs whose representatives may see the record: confirmed, not blocked. */
export async function recordScope(context: RequestContext): Promise<ResourceFacts | null> {
  const personId = personIdOf(context);
  if (!isUuidV7(personId)) return null;
  const person = (await loadRegistrants(context.services.db, [personId])).get(personId);
  return person ? { personIds: [personId], clubIds: person.clubIds } : null;
}

interface RecordPerson extends PublicCompetitor {
  readonly id: string;
  /** none: not hidden, but the person isn't a competitor (BR-REC-003). */
  readonly publicPage: "visible" | "hidden" | "none";
}

/** Null when there is no such person, or they have been erased. */
async function loadRecordPerson(db: Database, personId: string): Promise<RecordPerson | null> {
  const { rows } = await db.query<Omit<RecordPerson, "clubs">>(
    `SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
            p.profile_picture_key AS "pictureKey", p.judo_grade AS "judoGrade",
            CASE WHEN NOT COALESCE(p.public_page_visible, true) THEN 'hidden'
                 WHEN ${competitorCondition("p")} THEN 'visible'
                 ELSE 'none' END AS "publicPage"
       FROM persons p
      WHERE p.id = $1 AND p.erased_at IS NULL`,
    [personId],
  );
  const person = rows[0];
  return person ? { ...person, clubs: await loadConfirmedClubs(db, personId) } : null;
}

/** Built field by field: the opponent's internal ID leaves only as the ID of a public page. */
function matchView(match: CountedMatch, publicPageIds: ReadonlySet<string>) {
  const { competition, category, opponent } = match;
  const opponentId = opponent.internalPersonId;
  return {
    id: match.matchId,
    date: match.date,
    competition: { id: competition.id, slug: competition.slug, name: competition.name },
    category: { code: category.code, name: ltext(category.nameFi, category.nameEn) },
    weightClass: match.weightClass,
    classKey: match.classKey,
    round: match.round,
    result: match.result,
    winningScore: match.winningScore,
    otherReason: match.otherReason,
    techniqueType: match.techniqueType,
    opponent: {
      name: opponent.name,
      club: opponent.club,
      // Null whatever the reason: unlinked, hidden and erased look the same (BR-REC-021).
      publicPageId: opponentId !== null && publicPageIds.has(opponentId) ? opponentId : null,
    },
  };
}

function recordView(
  person: RecordPerson,
  { publicRecord, privateRecord }: CompetitorRecord,
  publicPageIds: ReadonlySet<string>,
) {
  const page = competitorPage(person, publicRecord);
  const { wins, losses, winPercentage } = privateRecord.summary;
  return {
    person: {
      id: person.id,
      firstName: page.firstName,
      lastName: page.lastName,
      avatar: page.avatar,
      avatarBelt: page.avatarBelt,
      clubs: page.clubs,
    },
    publicPage: person.publicPage,
    achievements: page.summary,
    totals: { wins, losses, winPercentage },
    // The private rows are the public ones in the same order.
    history: page.history.map((row, index) => ({
      ...row,
      wins: privateRecord.history[index]?.wins ?? 0,
      losses: privateRecord.history[index]?.losses ?? 0,
    })),
    matches: privateRecord.matches.map((match) => matchView(match, publicPageIds)),
  };
}

/**
 * BR-ADM-004. A Club Representative gets the whole record too, so one who is also an Administrator
 * isn't recorded for a member of their club.
 */
async function recordOpening(context: RequestContext, personId: string): Promise<void> {
  const { principal, services } = context;
  if (principal.kind !== "account" || !isAdministratorOver(principal, personId)) return;
  const federationRoles = principal.federationRoles.filter((role) => role !== "administrator");
  const facts = (await recordScope(context)) ?? {};
  const others = authorize({ ...principal, federationRoles }, "competitor_record.view_full", facts);
  if (!others.allowed) await recordPersonViewed(services, principal, personId);
}

export async function getCompetitorRecord(context: RequestContext): Promise<ApiResult> {
  const { db } = context.services;
  const personId = personIdOf(context);
  const person = await loadRecordPerson(db, personId);
  if (!person) throw problem(404, "not_found");
  const record = await loadCompetitorRecord(db, personId);
  const opponentIds = record.privateRecord.matches.flatMap(
    ({ opponent }) => opponent.internalPersonId ?? [],
  );
  const publicPageIds = await loadPublicPageIds(db, [...new Set(opponentIds)]);
  await recordOpening(context, personId);
  return { body: recordView(person, record, publicPageIds) };
}

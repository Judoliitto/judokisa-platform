// The public competitor page (features/competitor-record.md §4 getCompetitorPage). Anyone may read
// it, so the answer is built field by field from the public record only: nothing in it tells of a
// loss, a match or an opponent, or that something was left out (BR-REC-001, BR-REC-002).
import { isUuidV7 } from "@judokisa/db";
import { ltext } from "../competitions/overview.ts";
import { avatarOf } from "../persons/avatar.ts";
import { beltOf } from "../persons/belt.ts";
import { problem } from "../problem.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { finnishOrderSql } from "../search.ts";
import type { PublicRecord } from "./calculate.ts";
import { publicPageCondition } from "./competitor.ts";
import { loadCompetitorRecord } from "./repository.ts";

export interface PublicCompetitor {
  readonly firstName: string;
  readonly lastName: string;
  readonly pictureKey: string | null;
  /** Only for the belt of a chosen avatar; never in the answer. */
  readonly judoGrade: string | null;
  /** Those with a confirmed membership, in alphabetical order. */
  readonly clubs: readonly { readonly id: string; readonly name: string }[];
}

export async function loadConfirmedClubs(
  db: Database,
  personId: string,
): Promise<PublicCompetitor["clubs"]> {
  const { rows } = await db.query<{ id: string; name: string }>(
    `SELECT c.id, c.display_name AS name
       FROM club_memberships m JOIN clubs c ON c.id = m.club_id
      WHERE m.person_id = $1 AND m.status = 'confirmed'
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personId],
  );
  return rows;
}

/** Null when the person has no public page, whatever the reason (BR-REC-003). */
async function loadPublicCompetitor(
  db: Database,
  personId: string,
): Promise<PublicCompetitor | null> {
  const { rows } = await db.query<Omit<PublicCompetitor, "clubs">>(
    `SELECT p.first_name AS "firstName", p.last_name AS "lastName",
            p.profile_picture_key AS "pictureKey", p.judo_grade AS "judoGrade"
       FROM persons p
      WHERE p.id = $1 AND ${publicPageCondition("p")}`,
    [personId],
  );
  const person = rows[0];
  if (!person) return null;
  return { ...person, clubs: await loadConfirmedClubs(db, personId) };
}

export function competitorPage(person: PublicCompetitor, record: PublicRecord) {
  const { summary, history } = record;
  const { winsByScore } = summary;
  const avatar = avatarOf(person.pictureKey);
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    avatar,
    // Without an avatar there is no belt to draw, and it would tell of the grade.
    avatarBelt: avatar && beltOf(person.judoGrade),
    clubs: person.clubs.map(({ id, name }) => ({ id, name })),
    summary: {
      competitions: summary.competitions,
      firstPlaces: summary.firstPlaces,
      secondPlaces: summary.secondPlaces,
      thirdPlaces: summary.thirdPlaces,
      winsByScore: {
        ippon: winsByScore.ippon,
        wazaAri: winsByScore.wazaAri,
        yuko: winsByScore.yuko,
        other: winsByScore.other,
        notAvailable: winsByScore.notAvailable,
      },
    },
    history: history.map((row) => ({
      date: row.date,
      competition: {
        id: row.competition.id,
        slug: row.competition.slug,
        name: row.competition.name,
      },
      category: {
        code: row.category.code,
        name: ltext(row.category.nameFi, row.category.nameEn),
      },
      weightClass: row.weightClass,
      classKey: row.classKey,
      club: row.club,
      placement: row.placement,
    })),
  };
}

export async function getCompetitorPage({ params, services }: RequestContext): Promise<ApiResult> {
  const personId = params["personId"]?.toLowerCase() ?? "";
  const person = isUuidV7(personId) ? await loadPublicCompetitor(services.db, personId) : null;
  if (!person) throw problem(404, "not_found");
  const { publicRecord } = await loadCompetitorRecord(services.db, personId);
  return { body: competitorPage(person, publicRecord) };
}

// listCompetitionResults, getClassResults and getClubMedals (features/results-interface.md §4).
// Anyone may read them. Not public, without results and unknown get the same 404 (BR-RES-001).
import { isUuidV7 } from "@judokisa/db";
import { problem } from "../problem.ts";
import { loadPublicPageIds } from "../records/competitor.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { clubMedals } from "./club-medals.ts";
import { classResults, competitionResults } from "./public.ts";
import {
  loadClassResults,
  loadCompetitionResults,
  loadMedals,
  type CompetitorFact,
} from "./public-repository.ts";

/** One query for all of them, however many (BR-RES-005). */
const linkedPersons = (db: Database, competitors: readonly CompetitorFact[]) =>
  loadPublicPageIds(db, [...new Set(competitors.flatMap((one) => one.personId ?? []))]);

function competitionIdOf({ params }: RequestContext): string {
  const id = params["competitionId"]?.toLowerCase() ?? "";
  if (!isUuidV7(id)) throw problem(404, "not_found");
  return id;
}

export async function listCompetitionResults(context: RequestContext): Promise<ApiResult> {
  const { db } = context.services;
  const facts = await loadCompetitionResults(db, competitionIdOf(context));
  if (!facts) throw problem(404, "not_found");
  return { body: competitionResults(facts, await linkedPersons(db, facts.competitors)) };
}

export async function getClubMedals(context: RequestContext): Promise<ApiResult> {
  const facts = await loadMedals(context.services.db, competitionIdOf(context));
  if (!facts) throw problem(404, "not_found");
  return { body: { clubs: clubMedals(facts) } };
}

export async function getClassResults(context: RequestContext): Promise<ApiResult> {
  const { db } = context.services;
  const classKey = context.params["classKey"] ?? "";
  // As the import makes them (plan.ts classSlugs).
  if (!/^[a-z0-9-]+$/.test(classKey)) throw problem(404, "not_found");
  const facts = await loadClassResults(db, competitionIdOf(context), classKey);
  if (!facts) throw problem(404, "not_found");
  return {
    body: classResults(facts, await linkedPersons(db, facts.competitors)),
    // BR-RES-007.
    headers: { "x-robots-tag": "noindex" },
  };
}

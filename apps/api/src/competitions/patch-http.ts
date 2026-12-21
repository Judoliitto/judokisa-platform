import { isUuidV7, TransactionConflictError } from "@judokisa/db";
import { problem, problemCode } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { LEVELS } from "./calendar.ts";
import {
  bilingual,
  choice,
  integer,
  invalid,
  nullable,
  object,
  text,
  type Parser,
} from "./edit-input.ts";
import { AREAS } from "./calendar-http.ts";
import { isDate } from "./creation-http.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import { competitionKey } from "./overview.ts";
import { applyPatch, PatchError, type Patch, type Settings, type Logistics } from "./patch.ts";

function date(value: unknown, field: string) {
  return isDate(value) ? value : invalid(field);
}

const timestamp = nullable((value, field) => {
  // Reject rollover dates, local times, 24:00 and fractions that would lose
  // precision when the API reads the timestamp back as a JavaScript Date.
  if (
    typeof value !== "string" ||
    !isDate(value.slice(0, 10)) ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3}0*)?Z$/.test(value)
  )
    invalid(field);
  return new Date(value).toISOString();
});

function needs(value: unknown, field: string) {
  // Replacing a list deletes and inserts one row plus two indexes per
  // level. Leave room for the competition and audit writes (ADR-0003).
  if (!Array.isArray(value) || value.length > 1600) invalid(field);
  const levels = new Set<string>();
  return value.map((item: unknown, index) => {
    const row = object(item, ["minLicenseLevel", "minCount"]);
    const path = field + "/" + String(index);
    const minLicenseLevel = text(200)(row.minLicenseLevel, path + "/minLicenseLevel").trim();
    if (!minLicenseLevel || levels.has(minLicenseLevel)) invalid(path + "/minLicenseLevel");
    levels.add(minLicenseLevel);
    return { minLicenseLevel, minCount: integer()(row.minCount, path + "/minCount") };
  });
}

// BR-CMP-014. These two closed shapes are the only fields accepted on each operation.
type Schema<T> = { [K in keyof T]: Parser<T[K]> };
const settings = {
  name: (v, f) => text(200)(v, f).trim() || invalid(f),
  slug: (v, f) =>
    typeof v === "string" && v !== "kv" && competitionKey(v)?.column === "slug" ? v : invalid(f),
  level: choice(LEVELS),
  area: nullable(choice(AREAS)),
  startsOn: date,
  endsOn: date,
  registrationOpensAt: timestamp,
  registrationClosesAt: timestamp,
  changesAllowedUntil: timestamp,
  maxEntries: nullable(integer()),
  waitlistPromotion: choice(["automatic", "manual"]),
  weighIn: nullable(bilingual),
  entryFee: nullable(bilingual),
  paymentInstructions: nullable(bilingual),
  refereeReplyDays: nullable(integer()),
  openCall: (v, f) => (typeof v === "boolean" ? v : invalid(f)),
  previousEditionId: nullable((v, f) =>
    typeof v === "string" && isUuidV7(v.toLowerCase()) ? v.toLowerCase() : invalid(f),
  ),
} satisfies Schema<Settings>;

const logistics = {
  venueName: nullable(text(200)),
  streetAddress: nullable(text(200)),
  city: nullable(text(100)),
  tatamiCount: nullable(integer(1, 20)),
  matchDurationMinutes: nullable(integer(1, 10)),
  refereeTarget: nullable(integer(0)),
  refereeNeed: needs,
} satisfies Schema<Logistics>;

export function parsePatch(body: unknown, section: "settings" | "logistics"): Patch {
  const schema: Record<string, Parser<unknown>> = section === "settings" ? settings : logistics;
  const input = object(body, Object.keys(schema));
  const result: Record<string, unknown> = {};
  for (const [field, parse] of Object.entries(schema)) {
    if (Object.hasOwn(input, field)) result[field] = parse(input[field], field);
  }
  return result;
}

export async function patchCompetition(
  { principal, params, body, services, ifMatch }: RequestContext,
  section: "settings" | "logistics",
) {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { transactions, clock, recheckEligibility } = services;
  if (!transactions) throw problem(503, "service_unavailable");
  const version = requireIfMatch(ifMatch);
  const patch = parsePatch(body, section);
  try {
    return managedResponse(
      await applyPatch(
        transactions,
        clock,
        {
          actor: principal,
          competitionId: params.competitionId ?? "",
          ifMatch: version,
          section,
          patch,
        },
        recheckEligibility,
      ),
    );
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    if (!(error instanceof PatchError)) throw error;
    if (error.reason === "tatami_has_stream") throw problem(409, "tatami_has_stream");
    const code = problemCode(error.reason);
    throw problem(422, "validation_failed", {
      errors: error.fields.map((field) => ({ pointer: "/" + field, code })),
    });
  }
}

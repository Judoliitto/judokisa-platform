import { isUuidV7, TransactionConflictError } from "@judokisa/db";
import { problem, problemCode } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { LEVELS } from "./calendar.ts";
import { AREAS } from "./calendar-http.ts";
import { isDate } from "./creation-http.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import { competitionKey } from "./overview.ts";
import { applyPatch, PatchError, type Patch, type Settings, type Logistics } from "./patch.ts";

function invalid(field: string): never {
  throw problem(422, "validation_failed", {
    errors: [{ pointer: "/" + field, code: problemCode("invalid_value") }],
  });
}

function object(value: unknown, fields: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length)
    throw problem(422, "validation_failed");
  if (Object.keys(value).some((key) => !fields.includes(key))) throw problem(422, "unknown_field");
  return value as Record<string, unknown>;
}

type Parser<T> = (value: unknown, field: string) => T;
function nullable<T>(parse: Parser<T>): Parser<T | null> {
  return (value, field) => (value === null ? null : parse(value, field));
}

function text(max = Infinity): Parser<string> {
  return (value, field) => {
    if (
      typeof value !== "string" ||
      !value.isWellFormed() ||
      value.includes("\0") ||
      Array.from(value).length > max
    )
      invalid(field);
    return value;
  };
}

function integer(min = 1, max = 2147483647): Parser<number> {
  return (value, field) =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
      ? value
      : invalid(field);
}

function choice(values: readonly string[]): Parser<string> {
  return (value, field) =>
    typeof value === "string" && values.includes(value) ? value : invalid(field);
}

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

const bilingual = nullable((value, field) => {
  const { fi, en } = object(value, ["fi", "en"]);
  const finnish = text()(fi, field + "/fi");
  if (!finnish.trim()) invalid(field + "/fi");
  return { fi: finnish, en: nullable(text())(en, field + "/en") || null };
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
  weighIn: bilingual,
  entryFee: bilingual,
  paymentInstructions: bilingual,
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

// Sign-up with a first-time profile (features/identity-accounts.md BR-ID-010 – BR-ID-012).
// Identity claims (BR-ID-013) come with their own issue: every accepted profile gets a new Person
// and an active account. claim-invitations.ts creates an account for an existing Person.
import type { Tx } from "@judokisa/db";
import { ageOn } from "../principal.ts";
import { problemCode, type FieldIssue } from "../problem.ts";

export const genders = ["woman", "man", "unspecified"] as const;
export type Gender = (typeof genders)[number];

export interface FirstTimeProfile {
  readonly firstName: string;
  readonly lastName: string;
  /** ISO calendar date. */
  readonly dateOfBirth: string;
  readonly gender: Gender;
}

/**
 * The privacy notice version recorded on the account (privacy-and-data.md §6). The notice
 * itself waits for the federation's DPO (Q11). `draft` means no finalized notice was
 * shown; replace this local placeholder before real-user sign-up (Q102, #141).
 */
export const privacyNoticeVersion = "draft";

const fields = ["firstName", "lastName", "dateOfBirth", "gender"] as const;
const maxNameLength = 100;
const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

export type ProfileParse =
  | { readonly ok: true; readonly profile: FirstTimeProfile }
  | {
      readonly ok: false;
      readonly code: "unknown_field" | "validation_failed";
      readonly errors: FieldIssue[];
    };

/** Validates the request body. Problems name fields and codes only, never the values. */
export function parseFirstTimeProfile(body: unknown, today: string): ProfileParse {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      code: "validation_failed",
      errors: [{ pointer: "", code: problemCode("required") }],
    };
  }
  const record = body as Record<string, unknown>;
  const unknown = Object.keys(record).filter((key) => !(fields as readonly string[]).includes(key));
  if (unknown.length > 0) {
    return {
      ok: false,
      code: "unknown_field",
      errors: unknown.map((key) => ({ pointer: "/" + key, code: problemCode("unknown_field") })),
    };
  }
  const errors: FieldIssue[] = [];
  const name = (key: "firstName" | "lastName") => {
    const value = record[key];
    const trimmed = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (!trimmed) errors.push({ pointer: "/" + key, code: problemCode("required") });
    else if (trimmed.length > maxNameLength) {
      errors.push({
        pointer: "/" + key,
        code: problemCode("too_long"),
        params: { max: maxNameLength },
      });
    }
    return trimmed;
  };
  const firstName = name("firstName");
  const lastName = name("lastName");
  const dateOfBirth = record["dateOfBirth"];
  const dateIssue = dateOfBirthIssue(dateOfBirth, today);
  if (dateIssue) errors.push(dateIssue);
  const gender = record["gender"];
  if (typeof gender !== "string" || !(genders as readonly string[]).includes(gender)) {
    errors.push({
      pointer: "/gender",
      code: problemCode(gender === undefined || gender === "" ? "required" : "invalid_value"),
    });
  }
  if (errors.length > 0) return { ok: false, code: "validation_failed", errors };
  return {
    ok: true,
    profile: { firstName, lastName, dateOfBirth: dateOfBirth as string, gender: gender as Gender },
  };
}

/** A date of birth: an ISO calendar date from 1.1.1900 to today. Null when it is valid. */
export function dateOfBirthIssue(value: unknown, today: string): FieldIssue | null {
  if (typeof value !== "string" || value === "") {
    return { pointer: "/dateOfBirth", code: problemCode("required") };
  }
  if (!isCalendarDate(value)) return { pointer: "/dateOfBirth", code: problemCode("invalid_date") };
  if (value > today || value < "1900-01-01") {
    return { pointer: "/dateOfBirth", code: problemCode("out_of_range") };
  }
  return null;
}

function isCalendarDate(value: string) {
  const match = isoDate.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * BR-ID-012, hard rule 4: under 13 on the day by the exact date of birth, in Finnish time.
 * A person who turns 13 today may sign up; a 29 February birthday counts from 28 February in a
 * common year (Q42).
 */
export function signupAllowed(dateOfBirth: string, today: string): boolean {
  return (ageOn(dateOfBirth, today) ?? 0) >= 13;
}

export interface NewAccountIds {
  readonly accountId: string;
  readonly personId: string;
}

/**
 * Saves the active account of an identity that has none, and returns whether it was saved: not
 * when the identity is gone, or it or the Person has an account. An account that another
 * transaction is saving raises a conflict, so the next attempt sees it.
 */
export async function insertAccountRow(
  tx: Tx,
  subject: string,
  { accountId, personId }: NewAccountIds,
  createdBy: "self" | "guardian" | "administrator" | "claim_invitation",
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `
    INSERT INTO accounts (id,person_id,local_subject,status,created_by,privacy_notice_version)
    SELECT $1,$2,i.id,'active',$5,$4 FROM local_identities i WHERE i.id=$3
    ON CONFLICT DO NOTHING`,
    [accountId, personId, subject, privacyNoticeVersion, createdBy],
  );
  return rowCount === 1;
}

/**
 * Creates the Person and the active account of a new identity in one transaction. Safe to run
 * again: the identity's one account is decided by the unique `local_subject`, so a retry or a
 * second request that lost the race creates nothing and returns null.
 */
export async function insertAccount(
  tx: Tx,
  subject: string,
  ids: NewAccountIds,
  profile: FirstTimeProfile,
): Promise<NewAccountIds | null> {
  if (!(await insertAccountRow(tx, subject, ids, "self"))) return null;
  await tx.query(
    `
    INSERT INTO persons (id,first_name,last_name,date_of_birth,gender,created_via)
    VALUES ($1,$2,$3,$4,$5,'self_signup')`,
    [ids.personId, profile.firstName, profile.lastName, profile.dateOfBirth, profile.gender],
  );
  return ids;
}

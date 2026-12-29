// updatePerson (features/identity-accounts.md BR-ID-022 to BR-ID-025, BR-REC-010, BR-AUTH-020,
// features/admin.md BR-ADM-007): everything that is sent is saved in one transaction, or nothing.
import {
  authorize,
  isAdministratorOver,
  type AccountPrincipal,
  type Principal,
} from "@judokisa/authz";
import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import { nextUpdatedAt } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import { problemCode, type FieldIssue } from "../problem.ts";
import { personEtag } from "./date-of-birth.ts";
import { appendOpenings, seesAsAdministrator } from "./person-viewed.ts";
import {
  AUDITED_FIELDS,
  CONTACT_FIELDS,
  fieldRefusal,
  needsAdministrator,
  PERSON_FIELDS,
  personView,
  type PersonPatch,
  type PersonProfile,
} from "./profile.ts";
import {
  loadPersonClubs,
  loadPersonResource,
  loadProfile,
  reloadCaller,
  saveProfile,
} from "./profile-repository.ts";

export interface PersonEdit {
  readonly principal: AccountPrincipal;
  readonly personId: string;
  readonly ifMatch: string;
  readonly patch: PersonPatch;
}

export type PersonUpdate =
  /** `person` is null when the caller can no longer see them. */
  | { readonly outcome: "saved"; readonly person: ReturnType<typeof personView> | null }
  | { readonly outcome: "not_found" | "admin_required" }
  | { readonly outcome: "forbidden"; readonly errors: readonly FieldIssue[] }
  | { readonly outcome: "version_mismatch"; readonly etag: string };

/** The person as a caller who may see them does, or null when there is none. */
export async function viewPerson(db: Tx, principal: Principal, personId: string) {
  const person = await loadProfile(db, personId);
  return person && personView(principal, person, await loadPersonClubs(db, personId));
}

/**
 * The rights are decided again from what the transaction reads, so a link that ended or a
 * birthday that passed after the router's check counts (hard rule 4).
 */
export function updatePerson(
  { transactions, clock }: { transactions: TransactionRunner; clock: Clock },
  { principal, personId, ifMatch, patch }: PersonEdit,
): Promise<PersonUpdate> {
  return transactions.write("person.update", async (tx): Promise<PersonUpdate> => {
    const now = clock.now();
    const today = finnishToday(now);
    const caller = await reloadCaller(tx, principal, personId, today);
    const resource = await loadPersonResource(tx, caller, personId);
    const person = await loadProfile(tx, personId);
    if (!resource || !person) return { outcome: "not_found" };
    if (!authorize(caller, "profile.edit", resource).allowed) {
      return authorize(caller, "person.view", resource).allowed
        ? { outcome: "forbidden", errors: [] }
        : { outcome: "not_found" };
    }
    const errors = refusals(caller, person, patch);
    if (errors.length > 0) return { outcome: "forbidden", errors };
    if (needsAdministrator(caller, person, patch, today)) {
      return { outcome: "admin_required" };
    }
    const etag = personEtag(person.updatedAt);
    if (etag !== ifMatch) return { outcome: "version_mismatch", etag };

    const changed = PERSON_FIELDS.filter(
      (field) => field in patch && patch[field] !== person[field],
    );
    if (changed.length > 0) {
      const changes = pick(patch, changed);
      await saveProfile(tx, personId, changes, nextUpdatedAt(person.updatedAt ?? new Date(0), now));
      const audited = AUDITED_FIELDS.filter((field) => changed.includes(field));
      // An Administrator's change of contact details: which fields, never the values (BR-ADM-007).
      const contactFields = isAdministratorOver(caller, personId)
        ? CONTACT_FIELDS.filter((field) => changed.includes(field))
        : [];
      if (audited.length > 0 || contactFields.length > 0) {
        const via = relationship(caller, personId);
        await appendAudit(tx, {
          occurredAt: now,
          actorAccountId: caller.accountId,
          ...(via === "self" ? {} : { onBehalfOfPersonId: personId }),
          via,
          action: "person_changed",
          entityType: "person",
          entityId: personId,
          before: audited.length > 0 ? pick(person, audited) : null,
          after: {
            ...pick(patch, audited),
            ...(contactFields.length > 0 ? { contactFields } : {}),
          },
        });
      }
    } else if (seesAsAdministrator(caller, personId)) {
      // Nothing to save, but the answer has the person's details (BR-ADM-004).
      await appendOpenings(tx, caller, "person", [personId], now);
    }
    // The change itself can end or give rights: a date of birth decides both.
    const callerNow = await reloadCaller(tx, principal, personId, today);
    const visible = authorize(callerNow, "person.view", resource).allowed;
    return { outcome: "saved", person: visible ? await viewPerson(tx, callerNow, personId) : null };
  });
}

function refusals(caller: Principal, person: PersonProfile, patch: PersonPatch): FieldIssue[] {
  return PERSON_FIELDS.filter((field) => field in patch).flatMap((field) => {
    const pointer = "/" + field;
    switch (fieldRefusal(caller, person, field)) {
      case null:
        return [];
      case "guardian_only":
        return [{ pointer, code: problemCode("guardian_only") }];
      case "account_email":
        return [{ pointer, code: problemCode("account_email") }];
      case "not_allowed":
        return [{ pointer, code: problemCode("not_allowed") }];
    }
  });
}

function relationship(caller: AccountPrincipal, personId: string) {
  if (caller.personId === personId) return "self";
  return caller.guardianFor?.includes(personId) ? "guardian" : "administrator";
}

function pick<T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((key) => [key, from[key]])) as Pick<T, K>;
}

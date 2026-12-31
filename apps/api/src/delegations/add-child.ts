// `addChild` (features/delegations.md BR-ID-031 to BR-ID-036, BR-ID-049 to BR-ID-051): a new child
// with the caller as guardian, or a guardian request when the child is already in Judokisa.
import type { AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import {
  previousCreation,
  rememberCreation,
  replayWindow,
} from "../competitions/creation-repository.ts";
import { findMatches, lockMatching } from "../persons/matching.ts";
import { ageOn, finnishToday } from "../principal.ts";
import type { Services } from "../route.ts";
import {
  insertChild,
  insertGuardianRequest,
  loadOpenGuardianLink,
} from "./add-child-repository.ts";
import { endOverdueRequest, openStatus } from "./decide-delegation.ts";
import { loadDelegation } from "./delegation-repository.ts";
import { loadOwnRequests, loadPeople } from "./list-my-people.ts";
import type { NewChild } from "./new-child-input.ts";

type AddedChild =
  | {
      readonly outcome: "created";
      readonly person: Awaited<ReturnType<typeof loadPeople>>[number];
    }
  | {
      readonly outcome: "requested";
      readonly request: Awaited<ReturnType<typeof loadOwnRequests>>[number];
    };

/** Saved with the idempotency key: no personal data. */
interface SavedOutcome {
  readonly outcome: AddedChild["outcome"];
  readonly delegationId: string;
}

export type AddChildResult =
  | AddedChild
  | {
      readonly outcome:
        | "delegate_too_young"
        | "club_not_approved"
        | "child_not_minor"
        | "match_unclear"
        | "already_guardian"
        | "idempotency_key_reused"
        | "delegation_ended";
    };

/** The caller may act for a child, and the child is a child: 18 by the exact date of birth. */
export const isAdult = (age: number | null | undefined) => (age ?? 0) >= 18;

export function addChild(
  {
    transactions,
    clock,
    notifications,
  }: Pick<Services, "transactions" | "clock" | "notifications">,
  {
    principal,
    child,
    save,
  }: {
    readonly principal: AccountPrincipal;
    readonly child: NewChild;
    readonly save: { readonly key: string; readonly requestHash: string };
  },
): Promise<AddChildResult> {
  return transactions.write("delegation.request", async (tx): Promise<AddChildResult> => {
    const now = clock.now();
    const today = finnishToday(now);
    if (!isAdult(await loadAge(tx, principal.personId, today)))
      return { outcome: "delegate_too_young" };

    const key = {
      actorAccountId: principal.accountId,
      operation: "delegation.request" as const,
      key: save.key,
    };
    const previous = await previousCreation(tx, key);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== save.requestHash) return { outcome: "idempotency_key_reused" };
      return repeated(tx, principal, JSON.parse(previous.response_body) as SavedOutcome, now);
    }

    if (child.clubId !== null && !(await isApprovedClub(tx, child.clubId)))
      return { outcome: "club_not_approved" };
    if (isAdult(ageOn(child.dateOfBirth, today))) return { outcome: "child_not_minor" };

    await lockMatching(tx, child.dateOfBirth, now);
    const [match, ...others] = await findMatches(tx, child);
    if (others.length) return { outcome: "match_unclear" };

    const nextId = uuidv7Generator({ now: () => now });
    const context = { tx, notifications, principal, child, nextId, now };
    const saved = match ? await request(context, match) : await create(context);
    if (!saved) return { outcome: "already_guardian" };
    await rememberCreation(
      tx,
      key,
      nextId,
      previous?.id,
      save.requestHash,
      JSON.stringify(saved),
      now,
    );
    return result(tx, principal, saved, now);
  });
}

async function loadAge(tx: Tx, personId: string, today: string) {
  const { rows } = await tx.query<{ birth: string | null }>(
    "SELECT date_of_birth::text AS birth FROM persons WHERE id = $1",
    [personId],
  );
  return ageOn(rows[0]?.birth ?? null, today);
}

async function isApprovedClub(tx: Tx, clubId: string): Promise<boolean> {
  const { rows } = await tx.query("SELECT 1 FROM clubs WHERE id = $1 AND status = 'approved'", [
    clubId,
  ]);
  return rows.length > 0;
}

interface Change extends Pick<Services, "notifications"> {
  readonly tx: Tx;
  readonly principal: AccountPrincipal;
  readonly child: NewChild;
  readonly nextId: () => string;
  readonly now: Date;
}

/** No match: the child, the caller's guardian link and a requested membership in the club. */
async function create(change: Change): Promise<SavedOutcome> {
  const { tx, notifications, principal, now } = change;
  const { childId, delegationId } = await insertChild(tx, change);
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: principal.accountId,
    onBehalfOfPersonId: childId,
    via: "guardian",
    action: "delegation_created",
    entityType: "delegation",
    entityId: delegationId,
    before: null,
    after: { status: "active" },
    verificationMethod: "created_person",
  });
  await notifications.notify(tx, { id: "guardianLinkChanged", created: delegationId });
  return { outcome: "created", delegationId };
}

/**
 * One match: a request, or the caller's own pending one. Null when the caller already is the
 * child's guardian. What happens here must not depend on whether the child has an account, a
 * guardian or a club: the caller would learn it from the answer (BR-ID-031).
 */
async function request(change: Change, childId: string): Promise<SavedOutcome | null> {
  const { tx, notifications, principal, now } = change;
  const open = await loadOpenGuardianLink(tx, principal.personId, childId, finnishToday(now));
  if (open) {
    const status = openStatus(open, now);
    if (status === "active") return null;
    if (status === "requested") return { outcome: "requested", delegationId: open.id };
    // No job has ended it yet, and only one can be open.
    await endOverdueRequest(tx, { notifications }, open, now);
  }
  const delegationId = await insertGuardianRequest(tx, change, childId);
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: principal.accountId,
    via: "self",
    action: "delegation_created",
    entityType: "delegation",
    entityId: delegationId,
    before: null,
    after: { status: "requested" },
  });
  await notifications.notify(tx, { id: "guardianRequested", delegationId });
  return { outcome: "requested", delegationId };
}

/** The answer to a repeated request: the same record as it is now, and nothing is changed. */
async function repeated(
  tx: Tx,
  principal: AccountPrincipal,
  saved: SavedOutcome,
  now: Date,
): Promise<AddChildResult> {
  const stored = await loadDelegation(tx, saved.delegationId, finnishToday(now));
  const status = stored && openStatus(stored, now);
  if (!status) return { outcome: "delegation_ended" };
  // Approved in between: the caller sees the child in My people.
  if (saved.outcome === "requested" && status === "active") return { outcome: "already_guardian" };
  return result(tx, principal, saved, now);
}

/** The same rows as in `listMyPeople`. */
async function result(
  tx: Tx,
  principal: AccountPrincipal,
  { outcome, delegationId }: SavedOutcome,
  now: Date,
): Promise<AddedChild> {
  if (outcome === "created") {
    const people = await loadPeople(tx, principal, now, delegationId);
    if (people[0]) return { outcome, person: people[0] };
  } else {
    const requests = await loadOwnRequests(tx, principal, now);
    const own = requests.find(({ id }) => id === delegationId);
    if (own) return { outcome, request: own };
  }
  throw new Error("The added child or the request was not found");
}

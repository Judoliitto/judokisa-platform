// updateEntry (features/registration.md BR-REG-017, BR-REG-018): category, weight class, contact
// details and extra values. A request with anything the caller may not change now is refused as
// a whole. A category change may give a place to the waiting list (BR-REG-015).
import type { AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import { loadExtraFieldRows } from "../competitions/extra-field-repository.ts";
import { requireIfMatch } from "../competitions/managed-http.ts";
import { nextUpdatedAt } from "../competitions/version.ts";
import { appendOpenings, recordOpenings } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext, Services } from "../route.ts";
import { changeCounts } from "./counts.ts";
import {
  extraValueIssues,
  parseDryRun,
  parseEntryPatch,
  type EntryPatch,
} from "./create-entries-input.ts";
import { insertExtraValues, loadPersonFacts } from "./create-entries-repository.ts";
import { eligibility } from "./eligibility.ts";
import {
  EntryRefused,
  entryIdOf,
  loadEditableEntry,
  refusalProblem,
  type EditableEntry,
} from "./entry-access.ts";
import { changeRefusal } from "./entry-rules.ts";
import { loadEntryView, type LoadedEntry } from "./entry-view.ts";
import { loadExistingEntries } from "./options-repository.ts";
import { promoteWaitlisted } from "./promotion.ts";
import { loadTargetClass } from "./target-class.ts";

interface Change {
  readonly principal: AccountPrincipal;
  readonly entryId: string;
  readonly ifMatch: string;
  readonly patch: EntryPatch;
  readonly dryRun: boolean;
}

/** Carries the answer of a dry run out of the transaction, which it rolls back. */
class DryRunResult extends Error {
  readonly entry: LoadedEntry;
  constructor(entry: LoadedEntry) {
    super("dry_run");
    this.entry = entry;
  }
}

/** Checks a new category or weight class. True when an ineligible category was accepted. */
async function checkCategory(
  tx: Tx,
  { entry, personId }: EditableEntry,
  patch: EntryPatch,
  dryRun: boolean,
): Promise<boolean> {
  const { competitionId } = entry;
  const categoryId = patch.categoryId ?? entry.categoryId;
  const weightClass = patch.weightClass ?? entry.weightClass ?? "";
  const category = await loadTargetClass(tx, competitionId, categoryId, weightClass);
  if (categoryId === entry.categoryId) return false;

  const others = await loadExistingEntries(tx, competitionId, [personId]);
  if (others.some((other) => other.categoryId === categoryId))
    throw new EntryRefused("already_entered");
  const person = (await loadPersonFacts(tx, [personId])).get(personId);
  if (!person) throw new Error("Participant missing");
  const { eligible, warnings } = eligibility(person, category, Number(entry.startsOn.slice(0, 4)));
  const needsAcceptance = eligible === false && !dryRun;
  if (needsAcceptance && !patch.acceptWarnings)
    throw new EntryRefused("eligibility_warning", {
      errors: warnings.map((warning) => ({ pointer: "/categoryId", ...warning })),
    });
  // Its own waiting list is not offered yet (AC-REG-015).
  if (category.maxEntries !== null && category.registeredCount >= category.maxEntries)
    throw new EntryRefused("category_full");
  return needsAcceptance;
}

async function loadChanged(
  tx: Tx,
  principal: AccountPrincipal,
  entryId: string,
  now: Date,
): Promise<LoadedEntry> {
  const entry = await loadEntryView(tx, principal, entryId, now);
  if (!entry) throw new Error("Changed entry missing");
  return entry;
}

async function change(
  { clock, notifications }: Services,
  { principal, entryId, ifMatch, patch, dryRun }: Change,
  tx: Tx,
): Promise<LoadedEntry> {
  const now = clock.now();
  const { categoryId, weightClass, contactEmail, contactPhone, extraValues } = patch;
  const choosesClass = categoryId !== undefined || weightClass !== undefined;
  const contactOnly = !choosesClass && extraValues === undefined;
  const editable = await loadEditableEntry(tx, principal, entryId, ifMatch, (facts, staff) =>
    changeRefusal(facts, staff, contactOnly, now),
  );
  const { entry, personId, via } = editable;
  const { competitionId } = entry;
  // Only `acceptWarnings` was sent: nothing changes, so nothing is saved, audited or told.
  if (contactOnly && contactEmail === undefined && contactPhone === undefined)
    return loadChanged(tx, principal, entryId, now);

  const warningsAccepted = choosesClass && (await checkCategory(tx, editable, patch, dryRun));
  const extraFields = extraValues === undefined ? [] : await loadExtraFieldRows(tx, competitionId);
  if (extraValues !== undefined) {
    const fields = extraFields.map(({ field }) => field);
    const errors = extraValueIssues(fields, extraValues, "/", via !== "staff");
    if (errors.length) throw new EntryRefused("validation_failed", { errors });
  }

  const moves = categoryId !== undefined && categoryId !== entry.categoryId;
  await changeCounts(
    tx,
    competitionId,
    moves && entry.status === "registered"
      ? [
          { categoryId: entry.categoryId, change: -1 },
          { categoryId, change: 1 },
        ]
      : [],
  );
  const columns = Object.entries({
    category_id: categoryId,
    weight_class: weightClass,
    contact_email: contactEmail,
    contact_phone: contactPhone,
    updated_at: nextUpdatedAt(entry.updatedAt, now),
  }).filter(([, value]) => value !== undefined);
  await tx.query(
    `UPDATE entries SET ${columns.map(([name], index) => `${name} = $${String(index + 2)}`).join(", ")}
      WHERE id = $1`,
    [entryId, ...columns.map(([, value]) => value)],
  );
  if (extraValues !== undefined) {
    await tx.query("DELETE FROM entry_extra_values WHERE entry_id = $1", [entryId]);
    await insertExtraValues(tx, [{ id: entryId, extraValues }], {
      fieldIds: new Map(extraFields.map(({ id, field }) => [field.key, id])),
      nextId: uuidv7Generator(clock),
      now,
    });
  }

  // IDs and codes only: of the contact details and extra values just which fields were sent.
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: principal.accountId,
    ...(via === "self" ? {} : { onBehalfOfPersonId: personId }),
    via,
    action: "entry_changed",
    entityType: "entry",
    entityId: entryId,
    before: { categoryId: entry.categoryId, weightClass: entry.weightClass },
    after: {
      categoryId: categoryId ?? entry.categoryId,
      weightClass: weightClass ?? entry.weightClass,
      fields: Object.entries({ contactEmail, contactPhone, extraValues })
        .filter(([, value]) => value !== undefined)
        .map(([name]) => name),
      warningsAccepted,
    },
  });
  // Also when a waitlisted entry moves: its new category may have room for it.
  if (moves)
    await promoteWaitlisted(tx, notifications, {
      competitionId,
      actorAccountId: principal.accountId,
      now,
    });
  await notifications.notify(tx, { id: "entriesChanged", changed: [entryId] });

  const changed = await loadChanged(tx, principal, entryId, now);
  if (dryRun) throw new DryRunResult({ ...changed, view: { ...changed.view, version: ifMatch } });
  return changed;
}

export async function updateEntry(context: RequestContext): Promise<ApiResult> {
  const { principal, query, body, services, ifMatch } = context;
  if (principal.kind !== "account") throw problem(404, "not_found");
  const request: Change = {
    principal,
    entryId: entryIdOf(context),
    dryRun: parseDryRun(query),
    ifMatch: requireIfMatch(ifMatch),
    patch: parseEntryPatch(body),
  };
  const answer = ({ view }: LoadedEntry) => ({ body: view, headers: { etag: view.version } });
  try {
    const entry = await services.transactions.write("entry.update", async (tx) => {
      const changed = await change(services, request, tx);
      const { personIds } = changed.opening;
      await appendOpenings(tx, principal, "person", personIds, services.clock.now());
      return changed;
    });
    return answer(entry);
  } catch (error) {
    if (!(error instanceof DryRunResult)) throw refusalProblem(error);
    // The dry run's transaction is undone, so its opening is recorded in one of its own.
    const { entry } = error;
    await recordOpenings(services, principal, "person", entry.opening.personIds);
    return answer(entry);
  }
}

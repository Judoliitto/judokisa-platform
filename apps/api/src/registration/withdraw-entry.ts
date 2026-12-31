// withdrawEntry (features/registration.md BR-REG-019). Withdrawn is final. The freed place goes
// to the waiting list in the same transaction (BR-REG-015).
import type { AccountPrincipal } from "@judokisa/authz";
import { deadlinePassed } from "@judokisa/format";
import { appendAudit } from "../audit.ts";
import { requireIfMatch } from "../competitions/managed-http.ts";
import { nextUpdatedAt } from "../competitions/version.ts";
import { appendOpenings } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext, Services } from "../route.ts";
import { changeCounts } from "./counts.ts";
import { entryIdOf, loadEditableEntry, refusalProblem } from "./entry-access.ts";
import { withdrawalRefusal } from "./entry-rules.ts";
import { loadEntryView, type EntryView } from "./entry-view.ts";
import { promoteWaitlisted } from "./promotion.ts";

function withdraw(
  { transactions, clock, notifications }: Services,
  principal: AccountPrincipal,
  entryId: string,
  ifMatch: string,
): Promise<EntryView> {
  return transactions.write("entry.withdraw", async (tx) => {
    const now = clock.now();
    const { entry, personId, via } = await loadEditableEntry(
      tx,
      principal,
      entryId,
      ifMatch,
      (facts, staff) => withdrawalRefusal(facts, staff, now),
    );

    const { competitionId, categoryId, status, registrationClosesAt } = entry;
    const actorAccountId = principal.accountId;
    const freesPlace = status === "registered";
    await changeCounts(tx, competitionId, freesPlace ? [{ categoryId, change: -1 }] : []);
    await tx.query(
      `UPDATE entries SET status = 'withdrawn', waitlisted_at = NULL, withdrawn_at = $2,
              withdrawn_by_account_id = $3, withdraw_reason = 'withdrawn', updated_at = $4
        WHERE id = $1`,
      [entryId, now, actorAccountId, nextUpdatedAt(entry.updatedAt, now)],
    );
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId,
      ...(via === "self" ? {} : { onBehalfOfPersonId: personId }),
      via,
      action: "entry_withdrawn",
      entityType: "entry",
      entityId: entryId,
      before: { status },
      after: { status: "withdrawn" },
    });
    await notifications.notify(tx, { id: "entriesChanged", withdrawn: [entryId] });
    const late = registrationClosesAt !== null && deadlinePassed(registrationClosesAt, now);
    if (late && via !== "staff")
      await notifications.notify(tx, { id: "entriesWithdrawnLate", entryIds: [entryId] });
    if (freesPlace)
      await promoteWaitlisted(tx, notifications, { competitionId, actorAccountId, now });

    const changed = await loadEntryView(tx, principal, entryId, now);
    if (!changed) throw new Error("Withdrawn entry missing");
    await appendOpenings(tx, principal, "person", changed.opening.personIds, now);
    return changed.view;
  });
}

export async function withdrawEntry(context: RequestContext): Promise<ApiResult> {
  const { principal, services, ifMatch } = context;
  if (principal.kind !== "account") throw problem(404, "not_found");
  try {
    const entryId = entryIdOf(context);
    const entry = await withdraw(services, principal, entryId, requireIfMatch(ifMatch));
    return { body: entry, headers: { etag: entry.version } };
  } catch (error) {
    throw refusalProblem(error);
  }
}

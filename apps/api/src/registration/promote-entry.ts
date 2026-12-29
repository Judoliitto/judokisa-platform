// promoteEntry (features/registration-organizers.md BR-REG-104): staff promote from the waiting list
// by hand, in any order, while there is a free place. Registering over capacity (BR-REG-107) is
// not built yet.
import type { AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { requireIfMatch } from "../competitions/managed-http.ts";
import { version } from "../competitions/version.ts";
import { appendOpenings } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext, Services } from "../route.ts";
import { EntryRefused, entryIdOf, loadEntryFacts, refusalProblem } from "./entry-access.ts";
import { loadEntryView, type EntryView } from "./entry-view.ts";
import { loadWaitlist, places, registerWaitlisted, type Capacity } from "./promotion.ts";

async function categoryCapacity(tx: Tx, categoryId: string): Promise<Capacity> {
  const { rows } = await tx.query<{ max: number | null; registered: number }>(
    "SELECT max_entries AS max, registered_count AS registered FROM categories WHERE id = $1",
    [categoryId],
  );
  if (!rows[0]) throw new Error("Category of an entry missing");
  return rows[0];
}

function promote(
  { transactions, clock, notifications }: Services,
  principal: AccountPrincipal,
  entryId: string,
  ifMatch: string,
): Promise<EntryView> {
  return transactions.write("entry.promote", async (tx) => {
    const now = clock.now();
    const entry = await loadEntryFacts(tx, entryId);
    if (!entry) throw new EntryRefused("not_found");
    const etag = version(entry.updatedAt);
    if (etag !== ifMatch) throw new EntryRefused("version_mismatch", { etag });
    if (entry.competitionStatus !== "published") throw new EntryRefused("competition_ended");
    if (entry.status !== "waitlisted") throw new EntryRefused("invalid_status_change");

    const { competitionId, categoryId } = entry;
    const competition = await loadWaitlist(tx, competitionId, now);
    if (!competition) throw new Error("Competition of an entry missing");
    if (places(competition) <= 0 || places(await categoryCapacity(tx, categoryId)) <= 0)
      throw new EntryRefused("no_free_place");
    // Until the changes deadline the list's own order decides (BR-REG-015, Q131).
    if (competition.automatic) throw new EntryRefused("automatic_promotion");

    await registerWaitlisted(tx, notifications, [entry], {
      competitionId,
      actorAccountId: principal.accountId,
      now,
      via: "staff",
    });
    const changed = await loadEntryView(tx, principal, entryId, now);
    if (!changed) throw new Error("Promoted entry missing");
    await appendOpenings(tx, principal, "person", changed.opening.personIds, now);
    return changed.view;
  });
}

export async function promoteEntry(context: RequestContext): Promise<ApiResult> {
  const { principal, services, ifMatch } = context;
  if (principal.kind !== "account") throw problem(404, "not_found");
  try {
    const entryId = entryIdOf(context);
    const entry = await promote(services, principal, entryId, requireIfMatch(ifMatch));
    return { body: entry, headers: { etag: entry.version } };
  } catch (error) {
    throw refusalProblem(error);
  }
}

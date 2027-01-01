// The `family` job (ADR-0011): records what time has ended in guardian links, guardian requests
// and own-login invitations, and tells people. Access ended without it (BR-ID-041), so a late or
// missed run gives nobody any rights.
import {
  endOverdueInvitation,
  findOverdueInvitations,
  inviteAt18,
  lockOverdueInvitations,
} from "../accounts/system-invitations.ts";
import { endOverdueRequest } from "../delegations/decide-delegation.ts";
import {
  clearTypedNames,
  endedAt18,
  endLinksAt18,
  findPersonsWithLinksToEnd,
  findRequestsToEnd,
  findTypedNamesToClear,
  lockLinksToEnd,
  lockRequestsToEnd,
  lockTypedNamesToClear,
} from "../delegations/ended-by-time.ts";
import type { Job } from "./job.ts";

export const family: Job = {
  name: "family",
  run: async (run) => {
    const { notifications, via } = run;
    // One person per transaction, with all their links: each former guardian and the person get
    // one notice.
    await run.eachDue({
      name: "family.end_guardian_links",
      find: findPersonsWithLinksToEnd,
      lockDue: lockLinksToEnd,
      change: async (tx, links, now) => {
        await endLinksAt18(tx, links, now);
        await run.audit(
          tx,
          links.map(({ id }) => ({
            occurredAt: now,
            action: "delegation_expired",
            entityType: "delegation",
            entityId: id,
            before: { status: "active" },
            after: endedAt18,
          })),
        );
        await notifications.notify(tx, {
          id: "guardiansEndedAt18",
          delegationIds: links.map(({ id }) => id),
        });
        for (const personId of new Set(links.map((link) => link.personId)))
          await inviteAt18(tx, { notifications }, { personId, via }, now);
      },
    });

    await run.eachDue({
      name: "family.end_requests",
      find: findRequestsToEnd,
      lockDue: lockRequestsToEnd,
      change: async (tx, requests, now) => {
        for (const request of requests)
          await endOverdueRequest(tx, { notifications }, request, now, via);
      },
    });

    await run.eachDue({
      name: "family.end_invitations",
      find: findOverdueInvitations,
      lockDue: lockOverdueInvitations,
      change: async (tx, invitations, now) => {
        for (const invitation of invitations) await endOverdueInvitation(tx, invitation, via, now);
      },
    });

    await run.eachDue({
      name: "family.clear_typed_names",
      batchSize: 500,
      find: findTypedNamesToClear,
      lockDue: lockTypedNamesToClear,
      change: async (tx, requests, now) => {
        await clearTypedNames(tx, requests, now);
        // One entry per batch, with the count only (privacy-and-data.md §4.1).
        await run.audit(tx, [
          {
            occurredAt: now,
            action: "family.clear_typed_names",
            entityType: "job_run",
            entityId: run.runId,
            before: null,
            after: { requestsCleared: requests.length },
          },
        ]);
      },
    });
  },
};

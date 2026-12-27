// The `retention` job (ADR-0011): erases data whose time has passed (privacy-and-data.md §4,
// BR-PRV-002). Each row of that table becomes a step here.
import {
  eraseAddresses,
  findAddressesToErase,
  lockAddressesToErase,
} from "../notifications/retention.ts";
import { deleteRequests, findOldRequests, lockOldRequests } from "../app-keys/limits.ts";
import type { Job } from "./job.ts";

export const retention: Job = {
  name: "retention",
  run: async (run) => {
    await run.eachDue({
      name: "retention.erase_message_addresses",
      batchSize: 500,
      find: findAddressesToErase,
      lockDue: lockAddressesToErase,
      change: async (tx, rows, now) => {
        await eraseAddresses(
          tx,
          rows.map((row) => row.id),
          now,
        );
        // One entry per batch, with counts only (privacy-and-data.md §4.1). It is about the run.
        await run.audit(tx, [
          {
            occurredAt: now,
            action: "retention.erase_message_addresses",
            entityType: "job_run",
            entityId: run.runId,
            before: null,
            after: {
              addressesErased: rows.length,
              messagesGivenUp: rows.filter((row) => row.status === "queued").length,
            },
          },
        ]);
      },
    });
    // Counters without personal data, so there is nothing for the audit log.
    await run.eachDue({
      name: "retention.delete_app_requests",
      batchSize: 500,
      find: findOldRequests,
      lockDue: lockOldRequests,
      change: (tx, rows) =>
        deleteRequests(
          tx,
          rows.map((row) => row.id),
        ),
    });
  },
};

// The `complete-competitions` job (ADR-0011, BR-CMP-022): completes published competitions that
// nobody has completed 7 days after they ended, and tells their managers.
import {
  completeOverdueCompetition,
  findOverdueCompetitions,
  lockOverdueCompetitions,
} from "../competitions/status.ts";
import type { Job } from "./job.ts";

export const completeCompetitions: Job = {
  name: "complete-competitions",
  run: async (run) => {
    await run.eachDue({
      name: "complete_competitions.complete",
      find: findOverdueCompetitions,
      lockDue: lockOverdueCompetitions,
      change: async (tx, competitions, now) => {
        for (const competition of competitions) {
          const { action, before, after } = await completeOverdueCompetition(tx, competition, now);
          await run.audit(tx, [
            {
              occurredAt: now,
              action,
              entityType: "competition",
              entityId: competition.id,
              before,
              after,
            },
          ]);
          await run.notifications.notify(tx, {
            id: "competitionAutoCompleted",
            competitionId: competition.id,
          });
        }
      },
    });
  },
};

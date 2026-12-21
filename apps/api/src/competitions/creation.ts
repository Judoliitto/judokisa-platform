import { uuidv7Generator, type Clock, type TransactionRunner } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import type { ManagedCompetition } from "./management.ts";
import {
  type CreationKey,
  insertDraft,
  insertCategories,
  insertDraftPages,
  previousCreation,
  rememberCreation,
} from "./creation-repository.ts";
import type { LEVELS } from "./calendar.ts";

export interface NewCompetition {
  name: string;
  level: (typeof LEVELS)[number];
  startsOn: string;
  endsOn: string;
}

const replayWindow = 24 * 60 * 60 * 1000;

type CreationResult =
  { outcome: "idempotency_key_reused" } | { outcome: "created"; competition: ManagedCompetition };

export function createDraft(
  transactions: TransactionRunner,
  clock: Clock,
  key: CreationKey,
  draft: NewCompetition,
  request: string,
): Promise<CreationResult> {
  return transactions.write(key.operation, async (tx) => {
    const now = clock.now();
    const previous = await previousCreation(tx, key);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== request) return { outcome: "idempotency_key_reused" };
      return {
        outcome: "created",
        competition: JSON.parse(previous.response_body) as ManagedCompetition,
      };
    }

    const nextId = uuidv7Generator(clock);
    const id = nextId();
    const slug = await insertDraft(tx, id, draft, now);
    if (draft.level !== "Kata" && draft.level !== "Team")
      await insertCategories(tx, id, nextId, now);
    await insertDraftPages(tx, id, nextId, now);
    await appendAudit(tx, {
      actorAccountId: key.actorAccountId,
      action: "competition_created",
      occurredAt: now,
      entityType: "competition",
      entityId: id,
      before: null,
      after: { ...draft, slug, status: "draft" },
    });

    const competition = await loadManagedCompetition(tx, id, now);
    if (!competition) throw new Error("Created competition missing");
    await rememberCreation(
      tx,
      key,
      nextId,
      previous?.id,
      request,
      JSON.stringify(competition),
      now,
    );
    return { outcome: "created", competition };
  });
}

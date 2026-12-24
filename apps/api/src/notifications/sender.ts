// Sends the waiting messages of the outbox (ADR-0012 §2, BR-NTF-008 to BR-NTF-010). One message
// at a time, in three steps: claim it in a transaction, send it outside any transaction, and
// record the result. Logs hold IDs, counts and codes only (hard rule 2).
import {
  TransactionConflictError,
  type Clock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { code, errorFields, logId, type Logger } from "@judokisa/log";
import { catalog, type Catalog, type Facts } from "./catalog.ts";
import type { NotificationDefinition } from "./definition.ts";
import { EmailError, type Email, type EmailAdapter } from "./email.ts";
import type { EventOf, NotificationId } from "./events.ts";
import type { NotificationMessage } from "./message.ts";
import { findDueMessage, updateMessage, type DueMessage, type Outcome } from "./outbox.ts";
import { recordsStillTold } from "./recheck.ts";
import { renderMessage } from "./render.ts";
import { findMessages } from "./service.ts";

const minuteMs = 60_000;
/** How long a claimed message is kept from other senders. */
const holdMs = 5 * minuteMs;
/** One sending. Well inside the hold, so nobody else takes a message that is being sent. */
const sendLimitMs = 30_000;
/** After this, counted from the first attempt, a failed message is given up. */
const giveUpAfterMs = 24 * 60 * minuteMs;

export interface SenderDeps {
  readonly clock: Clock;
  readonly transactions: TransactionRunner;
  readonly email: EmailAdapter;
  /** Only messages stored under this web address are sent. */
  readonly siteUrl: string;
  readonly log: Logger;
  /** For tests. */
  readonly definitions?: Catalog;
  /** For tests. */
  readonly timeLimitMs?: number;
}

export interface SendResult {
  sent: number;
  /** The recipient could no longer be told. */
  dropped: number;
  /** Failed now and tried again later. */
  waiting: number;
  /** Given up. */
  failed: number;
}

export interface Sender {
  /**
   * Sends everything that is due now. Failed sendings are recorded, not thrown: it throws only if
   * the database can't be used. `stop` ends it between two messages.
   */
  readonly sendDue: (stop?: AbortSignal) => Promise<SendResult>;
}

/** The wait after the given number of attempts: 1 minute, then doubling, at most an hour. */
export const waitMs = (attempts: number) => Math.min(60, 2 ** (attempts - 1)) * minuteMs;

/** A claimed message: `attempts` includes the coming one. */
interface Claimed {
  readonly id: string;
  readonly email: Email;
  readonly attempts: number;
  readonly firstAttemptAt: Date;
  readonly heldUntil: Date;
}

/** Checks the recipient again and makes the text, with the secret link if there is one. */
async function prepare<Id extends NotificationId>(
  tx: Tx,
  event: EventOf<Id>,
  stored: NotificationMessage<Id>,
  context: { address: string; siteUrl: string; now: Date; definitions: Catalog },
): Promise<Email | null> {
  const { address, siteUrl, now, definitions } = context;
  const { recipient } = stored;
  const definition: NotificationDefinition<EventOf<Id>, Facts[Id]> = definitions[event.id];
  const records = await recordsStillTold(
    tx,
    { recipient, records: stored.records, address },
    await findMessages(tx, event, now, definitions),
    definition.tellsEntrySide,
  );
  if (!records) return null;
  const link = await definition.secretLink?.(tx, { event, recipient, records, siteUrl, now });
  const text = await renderMessage(tx, { ...stored, records }, { link, definitions });
  return { to: address, ...text };
}

/** Sends with a time limit that holds also if the adapter ignores its signal. */
async function sendInTime(adapter: EmailAdapter, email: Email, limitMs: number) {
  const timeout = new AbortController();
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    late.reject(new EmailError(code("time_limit")));
    timeout.abort();
  }, limitMs);
  try {
    return await Promise.race([adapter.send(email, timeout.signal), late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

/** Codes only: an error's message can repeat the address. */
const failureFields = (error: unknown) =>
  error instanceof EmailError
    ? { reason: error.reason, httpStatus: error.httpStatus }
    : { reason: code("unexpected_error"), httpStatus: undefined, ...errorFields(error) };

export function createSender(deps: SenderDeps): Sender {
  const { clock, transactions, email: adapter, siteUrl, log } = deps;
  const { definitions = catalog, timeLimitMs = sendLimitMs } = deps;

  /** Records a failed attempt: the next one, or giving up. */
  async function recordFailure(
    message: { id: string; attempts: number; firstAttemptAt: Date },
    wasAttempts: number,
    error: unknown,
  ): Promise<"waiting" | "failed" | null> {
    const { id, attempts, firstAttemptAt } = message;
    const { recorded, status } = await transactions.write("notifications.record", async (tx) => {
      const now = clock.now();
      const outcome: Outcome =
        now.getTime() - firstAttemptAt.getTime() >= giveUpAfterMs
          ? { status: "failed" }
          : { status: "queued", nextAttemptAt: new Date(now.getTime() + waitMs(attempts)) };
      const counts = { was: wasAttempts, now: attempts };
      return {
        recorded: await updateMessage(tx, id, counts, firstAttemptAt, outcome, now),
        status: outcome.status,
      };
    });
    const fields = { messageId: logId(id), attempts, ...failureFields(error) };
    if (!recorded) log.warn("message.hold_lost", fields);
    else if (status === "failed") log.error("message.given_up", fields);
    else log.warn("message.sending_failed", fields);
    if (!recorded) return null;
    return status === "failed" ? "failed" : "waiting";
  }

  /**
   * Takes one due message. The UPDATE that holds it conflicts with another sender's, so only one
   * of them gets it and the other looks again.
   */
  async function claim(): Promise<Claimed | keyof SendResult | "nothing" | "lost"> {
    let taken: DueMessage | undefined;
    try {
      return await transactions.write("notifications.claim", async (tx) => {
        taken = undefined;
        const now = clock.now();
        const due = await findDueMessage(tx, siteUrl, now);
        if (!due) return "nothing";
        taken = due;
        const attempts = due.attempts + 1;
        const firstAttemptAt = due.firstAttemptAt ?? now;
        const heldUntil = new Date(now.getTime() + holdMs);
        const update = (was: number, outcome: Outcome) =>
          updateMessage(tx, due.id, { was, now: attempts }, firstAttemptAt, outcome, now);
        if (!(await update(due.attempts, { status: "queued", nextAttemptAt: heldUntil })))
          return "lost";
        const email = await prepare(tx, due.event, due.message, {
          address: due.address,
          siteUrl,
          now,
          definitions,
        });
        if (!email) {
          await update(attempts, { status: "dropped" });
          return "dropped";
        }
        return { id: due.id, email, attempts, firstAttemptAt, heldUntil };
      });
    } catch (error) {
      // Conflicts are not this message's fault.
      if (!taken || error instanceof TransactionConflictError) throw error;
      // One message that can't be prepared must not stop the others. Nothing of the claim was
      // saved, so the row still has the earlier number of attempts.
      const { id, attempts, firstAttemptAt } = taken;
      const failed = {
        id,
        attempts: attempts + 1,
        firstAttemptAt: firstAttemptAt ?? clock.now(),
      };
      return (await recordFailure(failed, attempts, error)) ?? "lost";
    }
  }

  async function send(message: Claimed): Promise<keyof SendResult | "lost"> {
    const { id, attempts, firstAttemptAt, heldUntil } = message;
    // The process may have slept since the claim. Then another sender may have the message soon.
    if (clock.now().getTime() + timeLimitMs >= heldUntil.getTime()) return "lost";
    let providerMessageId: string | null;
    try {
      providerMessageId = await sendInTime(adapter, message.email, timeLimitMs);
    } catch (error) {
      return (await recordFailure(message, attempts, error)) ?? "lost";
    }
    // If this fails, the hold ends and the message is sent again: twice, but not lost.
    const recorded = await transactions.write("notifications.record", (tx) =>
      updateMessage(
        tx,
        id,
        { was: attempts, now: attempts },
        firstAttemptAt,
        { status: "sent", providerMessageId },
        clock.now(),
      ),
    );
    if (!recorded) log.warn("message.hold_lost", { messageId: logId(id), attempts });
    return recorded ? "sent" : "lost";
  }

  return {
    async sendDue(stop) {
      const counts: SendResult = { sent: 0, dropped: 0, waiting: 0, failed: 0 };
      while (!stop?.aborted) {
        const claimed = await claim();
        if (claimed === "nothing") break;
        const result = typeof claimed === "string" ? claimed : await send(claimed);
        if (result !== "lost") counts[result] += 1;
      }
      const { sent, dropped, waiting, failed } = counts;
      if (sent + dropped + waiting + failed > 0) {
        log.info("messages.handled", { sent, dropped, waiting, failed });
      }
      return counts;
    },
  };
}

// Who a notification is for, in tests on a real database.
import assert from "node:assert/strict";
import { createTransactionRunner, type Clock, type Tx } from "@judokisa/db";
import type { NotificationEvent } from "../src/notifications/events.ts";
import type { NotificationMessage, RecordRefs } from "../src/notifications/message.ts";
import { createNotifications } from "../src/notifications/service.ts";

/** Raises the event after `change`, records its messages and rolls everything back. */
export async function noticesAfter(
  pool: Parameters<typeof createTransactionRunner>[0],
  clock: Clock,
  event: NotificationEvent,
  change: (tx: Tx) => Promise<unknown>,
): Promise<readonly NotificationMessage[]> {
  let recorded: readonly NotificationMessage[] = [];
  const notifications = createNotifications({
    clock,
    delivery: {
      enqueue: (_tx, messages) => {
        recorded = messages;
        return Promise.resolve();
      },
    },
  });
  await assert.rejects(
    createTransactionRunner(pool).write("test.notices", async (tx) => {
      await change(tx);
      await notifications.notify(tx, event);
      throw new Error("roll back the test");
    }),
    /roll back the test/,
  );
  return recorded;
}

/** Each message as "kind:recipient" → its records. */
export const recordsByRecipient = <Value>(
  messages: readonly NotificationMessage[],
  of: (records: RecordRefs) => Value,
): Record<string, Value> =>
  Object.fromEntries(
    messages.map(({ recipient, records }) => [
      recipient.kind === "account"
        ? `account:${recipient.accountId}`
        : `entry_contact:${recipient.entryId}`,
      of(records),
    ]),
  );

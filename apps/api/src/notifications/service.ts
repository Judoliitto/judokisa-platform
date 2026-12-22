// The notification service (features/notifications.md). Features call `notify` once per change
// or batch; recipients, duplicates and grouping are handled here, above the delivery port.
import type { Clock, Tx } from "@judokisa/db";
import { finnishToday } from "../principal.ts";
import { catalog } from "./catalog.ts";
import type { NotificationDelivery } from "./delivery.ts";
import type { Found } from "./definition.ts";
import type { EventOf, NotificationEvent, NotificationId } from "./events.ts";
import type { Language, NotificationMessage, RecipientRef } from "./message.ts";

export interface Notifications {
  /**
   * Call inside the write transaction, after the change (BR-NTF-001). Reads and writes only
   * through `tx`, so a retried transaction repeats it and a rolled-back one leaves nothing.
   */
  readonly notify: (tx: Tx, event: NotificationEvent) => Promise<void>;
}

const recipientKey = (ref: RecipientRef) =>
  ref.kind === "account" ? `account:${ref.accountId}` : `entry_contact:${ref.entryId}`;

/** One message per recipient, with the records of every time it was found (BR-NTF-003). */
export function groupByRecipient<Id extends NotificationId>(
  notificationId: Id,
  found: readonly Found[],
): NotificationMessage<Id>[] {
  const groups = new Map<
    string,
    { recipient: RecipientRef; language: Language; records: Map<string, Set<string>> }
  >();
  for (const { recipient, records, language } of found) {
    const key = recipientKey(recipient);
    let group = groups.get(key);
    if (!group) {
      group = { recipient, language: "fi", records: new Map() };
      groups.set(key, group);
    }
    if (language) group.language = language;
    for (const [kind, ids] of Object.entries(records)) {
      const all = group.records.get(kind) ?? new Set<string>();
      group.records.set(kind, all);
      for (const id of ids) all.add(id);
    }
  }
  return [...groups.values()].map(({ recipient, language, records }) => ({
    notificationId,
    recipient,
    language,
    records: Object.fromEntries([...records].map(([kind, ids]) => [kind, [...ids].sort()])),
  }));
}

export function createNotifications(deps: {
  readonly clock: Clock;
  readonly delivery: NotificationDelivery;
}): Notifications {
  const { clock, delivery } = deps;
  if (typeof (delivery as Partial<NotificationDelivery> | undefined)?.enqueue !== "function") {
    throw new Error("Missing API dependency: delivery.enqueue");
  }
  return {
    // Generic, so that an event stays paired with its own definition as events are added.
    async notify<Id extends NotificationId>(tx: Tx, event: EventOf<Id>) {
      const today = finnishToday(clock.now());
      const found = await catalog[event.id].recipients(tx, event, today);
      const messages = groupByRecipient(event.id, found);
      if (messages.length) await delivery.enqueue(tx, messages);
    },
  };
}

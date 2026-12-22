// What the notification service hands to the delivery port (features/notifications.md).
// A message refers to people and records by identifier only: no email address, name or text.

/** Who a message is for. The delivery adapter resolves the address in `enqueue` (#212). */
export type RecipientRef =
  | { readonly kind: "account"; readonly accountId: string }
  /** The contact details stored on an entry (BR-REG-011). */
  | { readonly kind: "entry_contact"; readonly entryId: string };

export type Language = "fi" | "en";

/** The records a message is about, by kind, e.g. `{ competitionId: [..], entryId: [..] }`. */
export type RecordRefs = Readonly<Record<string, readonly string[]>>;

export interface NotificationMessage<Id extends string = string> {
  readonly notificationId: Id;
  readonly recipient: RecipientRef;
  readonly language: Language;
  readonly records: RecordRefs;
}

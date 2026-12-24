// What the notification service hands to the delivery port (features/notifications.md).
// A message refers to people and records by identifier only: no email address, name or text.

/** Who a message is for. The outbox resolves the address in `enqueue`. */
export type RecipientRef =
  | { readonly kind: "account"; readonly accountId: string }
  /** The contact details stored on an entry (BR-REG-011). */
  | { readonly kind: "entry_contact"; readonly entryId: string }
  /** The invited address of a pending claim invitation. */
  | { readonly kind: "invitation"; readonly invitationId: string };

/** The ID of the record that `kind` names. */
export function recipientId(ref: RecipientRef): string {
  switch (ref.kind) {
    case "account":
      return ref.accountId;
    case "entry_contact":
      return ref.entryId;
    case "invitation":
      return ref.invitationId;
  }
}

export function recipientRef(kind: RecipientRef["kind"], id: string): RecipientRef {
  switch (kind) {
    case "account":
      return { kind, accountId: id };
    case "entry_contact":
      return { kind, entryId: id };
    case "invitation":
      return { kind, invitationId: id };
  }
}

export const sameRecipient = (a: RecipientRef, b: RecipientRef) =>
  a.kind === b.kind && recipientId(a) === recipientId(b);

export type Language = "fi" | "en";

/** The records a message is about, by kind, e.g. `{ competitionId: [..], entryId: [..] }`. */
export type RecordRefs = Readonly<Record<string, readonly string[]>>;

/** Every kind that holds entries ends this way: `entryId`, `createdEntryId`. */
export const isEntryKind = (kind: string) => /entryId$/i.test(kind);

export interface NotificationMessage<Id extends string = string> {
  readonly notificationId: Id;
  readonly recipient: RecipientRef;
  readonly language: Language;
  readonly records: RecordRefs;
}

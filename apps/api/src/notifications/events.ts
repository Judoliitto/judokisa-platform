// Every notification event a feature can raise. An event names its NTF- ID
// (features/notifications.md) and the records that changed, by identifier only.

export type NotificationEvent = {
  /** A published competition was cancelled. */
  readonly id: "NTF-CMP-001";
  readonly competitionId: string;
};

export type NotificationId = NotificationEvent["id"];
export type EventOf<Id extends NotificationId> = Extract<NotificationEvent, { id: Id }>;

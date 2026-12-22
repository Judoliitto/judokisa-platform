// Every notification event a feature can raise: its NTF- ID (features/notifications.md) and
// the records that changed, by identifier only.
interface Events {
  /** A published competition was cancelled. */
  "NTF-CMP-001": { readonly competitionId: string };
}

export type NotificationId = keyof Events;

/** Mapped over the IDs so that generic code can pair an event with its catalog definition. */
export type EventOf<Id extends NotificationId> = {
  [K in Id]: { readonly id: K } & Events[K];
}[Id];

export type NotificationEvent = EventOf<NotificationId>;

// Every notification event a feature can raise: its NTF- ID (features/notifications.md) and
// the records that changed, by identifier only.
interface Events {
  /** A published competition was cancelled. */
  "NTF-CMP-001": { readonly competitionId: string };
  /**
   * Entries of one competition were created, changed or withdrawn: raise once, after the
   * whole batch, with each entry in one list. A waitlisted entry (NTF-REG-002) is included.
   */
  "NTF-REG-001": {
    readonly created?: readonly string[];
    readonly changed?: readonly string[];
    readonly withdrawn?: readonly string[];
  };
  /** Waitlisted entries of one competition were promoted: once, with all of them. */
  "NTF-REG-003": { readonly entryIds: readonly string[] };
  /**
   * The registrant side withdrew entries of one competition after `registration_closes_at`
   * (the caller checks the time). NTF-REG-001 is raised as well.
   */
  "NTF-REG-004": { readonly entryIds: readonly string[] };
}

export type NotificationId = keyof Events;

/** Mapped over the IDs so that generic code can pair an event with its catalog definition. */
export type EventOf<Id extends NotificationId> = {
  [K in Id]: { readonly id: K } & Events[K];
}[Id];

export type NotificationEvent = EventOf<NotificationId>;

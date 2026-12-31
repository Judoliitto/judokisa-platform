// Every notification event a feature can raise: its NTF- ID (features/notifications.md) and
// the records that changed, by identifier only.
interface Events {
  /** A published competition was cancelled. */
  "NTF-CMP-001": { readonly competitionId: string };
  /** The nightly job completed a competition. Not when a person did. */
  "NTF-CMP-004": { readonly competitionId: string };
  /**
   * Entries of one competition were created, changed or withdrawn: raise once, after the
   * whole batch, with each entry in one list. A waitlisted entry (NTF-REG-002) is included.
   */
  "NTF-REG-001": {
    readonly created?: readonly string[];
    readonly changed?: readonly string[];
    readonly withdrawn?: readonly string[];
    /** Moved together to one weight class (BR-REG-119), grouped by the class they left. */
    readonly moved?: readonly {
      readonly categoryCode: string;
      readonly weightClass: string | null;
      readonly entryIds: readonly string[];
    }[];
  };
  /** Waitlisted entries of one competition were promoted: once, with all of them. */
  "NTF-REG-003": { readonly entryIds: readonly string[] };
  /**
   * The registrant side withdrew entries of one competition after `registration_closes_at`
   * (the caller checks the time). NTF-REG-001 is raised as well.
   */
  "NTF-REG-004": { readonly entryIds: readonly string[] };
  /** A claim invitation was made. Raise after it and its action token have been saved. */
  "NTF-ID-007": { readonly invitationId: string };
  /** A claim invitation was accepted. */
  "NTF-ID-008": { readonly invitationId: string };
  /** A guardian request was made on an existing person. */
  "NTF-ID-009": { readonly delegationId: string };
  /** A guardian request was approved, rejected or expired. Not when the requester cancelled it. */
  "NTF-ID-010": { readonly delegationId: string };
  /**
   * A guardian link became active, or an active one was ended by a person. Not the end at 18
   * (NTF-ID-015), nor a request that never became a link.
   */
  "NTF-ID-013": { readonly created: string } | { readonly ended: string };
  /**
   * The nightly job ended a person's guardian links at 18: once per person, with every link it
   * ended (`status = expired`, `end_reason = turned_18`), and without ended requests.
   */
  "NTF-ID-015": { readonly delegationIds: readonly string[] };
  /** An Administrator made a claim invitation: tell the minor's guardians. */
  "NTF-ID-016": { readonly invitationId: string };
}

export type NotificationId = keyof Events;

/** Mapped over the IDs so that generic code can pair an event with its catalog definition. */
export type EventOf<Id extends NotificationId> = {
  [K in Id]: { readonly id: K } & Events[K];
}[Id];

export type NotificationEvent = EventOf<NotificationId>;

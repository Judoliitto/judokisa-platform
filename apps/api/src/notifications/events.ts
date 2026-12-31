// Every notification event a feature can raise, named after what happened, and the records that
// changed, by identifier only. Each comment starts with its NTF- ID in the specs
// (features/notifications.md).
interface Events {
  /** NTF-CMP-001: a published competition was cancelled. */
  competitionCancelled: { readonly competitionId: string };
  /** NTF-CMP-004: the nightly job completed a competition. Not when a person did. */
  competitionAutoCompleted: { readonly competitionId: string };
  /**
   * NTF-REG-001: entries of one competition were created, changed or withdrawn. Raise once, after
   * the whole batch, with each entry in one list. A waitlisted entry (NTF-REG-002) is included.
   */
  entriesChanged: {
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
  /** NTF-REG-003: waitlisted entries of one competition were promoted: once, with all of them. */
  entriesPromoted: { readonly entryIds: readonly string[] };
  /**
   * NTF-REG-004: the registrant side withdrew entries of one competition after
   * `registration_closes_at` (the caller checks the time). `entriesChanged` is raised as well.
   */
  entriesWithdrawnLate: { readonly entryIds: readonly string[] };
  /** NTF-ID-007: a claim invitation was made. Raise after it and its action token have been saved. */
  invitedToClaim: { readonly invitationId: string };
  /** NTF-ID-008: a claim invitation was accepted. */
  invitationAccepted: { readonly invitationId: string };
  /** NTF-ID-009: a guardian request was made on an existing person. */
  guardianRequested: { readonly delegationId: string };
  /**
   * NTF-ID-010: a guardian request was approved, rejected or expired. Not when the requester
   * cancelled it.
   */
  guardianRequestDecided: { readonly delegationId: string };
  /**
   * NTF-ID-013: a guardian link became active, or an active one was ended by a person. Not the end
   * at 18 (`guardiansEndedAt18`), nor a request that never became a link.
   */
  guardianLinkChanged: { readonly created: string } | { readonly ended: string };
  /**
   * NTF-ID-015: the nightly job ended a person's guardian links at 18. Once per person, with every
   * link it ended (`status = expired`, `end_reason = turned_18`), and without ended requests.
   */
  guardiansEndedAt18: { readonly delegationIds: readonly string[] };
  /** NTF-ID-016: an Administrator made a claim invitation: tell the minor's guardians. */
  guardianToldOfInvitation: { readonly invitationId: string };
}

export type NotificationId = keyof Events;

/** Mapped over the IDs so that generic code can pair an event with its catalog definition. */
export type EventOf<Id extends NotificationId> = {
  [K in Id]: { readonly id: K } & Events[K];
}[Id];

export type NotificationEvent = EventOf<NotificationId>;

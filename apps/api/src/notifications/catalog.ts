// The catalog: one definition for every event. A new notification adds an event (events.ts)
// and its definition here; the service does not change.
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import { competitionCancelled, type CancellationFacts } from "./competition-cancelled.ts";
import { competitionAutoCompleted, type CompletionFacts } from "./competition-auto-completed.ts";
import {
  guardianLinkChanged,
  guardianRequestDecided,
  guardianRequested,
  guardiansEndedAt18,
  type GuardianLinkFacts,
} from "./guardian-links.ts";
import {
  guardianToldOfInvitation,
  invitationAccepted,
  invitedToClaim,
  type InvitationFacts,
} from "./claim-invitations.ts";
import {
  entriesChanged,
  entriesPromoted,
  entriesWithdrawnLate,
  type RegistrationFacts,
} from "./registration.ts";

export interface Facts {
  competitionCancelled: CancellationFacts;
  competitionAutoCompleted: CompletionFacts;
  entriesChanged: RegistrationFacts;
  entriesPromoted: RegistrationFacts;
  entriesWithdrawnLate: RegistrationFacts;
  invitedToClaim: InvitationFacts;
  invitationAccepted: InvitationFacts;
  guardianRequested: GuardianLinkFacts;
  guardianRequestDecided: GuardianLinkFacts;
  guardianLinkChanged: GuardianLinkFacts;
  guardiansEndedAt18: GuardianLinkFacts;
  guardianToldOfInvitation: InvitationFacts;
}

export type Catalog = {
  readonly [Id in NotificationId]: NotificationDefinition<EventOf<Id>, Facts[Id]>;
};

export const catalog: Catalog = {
  competitionCancelled,
  competitionAutoCompleted,
  entriesChanged,
  entriesPromoted,
  entriesWithdrawnLate,
  invitedToClaim,
  invitationAccepted,
  guardianRequested,
  guardianRequestDecided,
  guardianLinkChanged,
  guardiansEndedAt18,
  guardianToldOfInvitation,
};

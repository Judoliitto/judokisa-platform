// The catalog: one definition for every event. A new notification adds an event (events.ts)
// and its definition here; the service does not change.
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import { competitionCancelled, type CancellationFacts } from "./ntf-cmp-001.ts";
import { competitionAutoCompleted, type CompletionFacts } from "./ntf-cmp-004.ts";
import {
  guardianLinkChanged,
  guardianRequestDecided,
  guardianRequested,
  guardiansEndedAt18,
  type GuardianLinkFacts,
} from "./ntf-id-delegations.ts";
import {
  guardianToldOfInvitation,
  invitationAccepted,
  invitedToClaim,
  type InvitationFacts,
} from "./ntf-id-invitations.ts";
import {
  entriesPromoted,
  entriesSubmitted,
  entriesWithdrawnLate,
  type RegistrationFacts,
} from "./ntf-reg.ts";

export interface Facts {
  "NTF-CMP-001": CancellationFacts;
  "NTF-CMP-004": CompletionFacts;
  "NTF-REG-001": RegistrationFacts;
  "NTF-REG-003": RegistrationFacts;
  "NTF-REG-004": RegistrationFacts;
  "NTF-ID-007": InvitationFacts;
  "NTF-ID-008": InvitationFacts;
  "NTF-ID-009": GuardianLinkFacts;
  "NTF-ID-010": GuardianLinkFacts;
  "NTF-ID-013": GuardianLinkFacts;
  "NTF-ID-015": GuardianLinkFacts;
  "NTF-ID-016": InvitationFacts;
}

export type Catalog = {
  readonly [Id in NotificationId]: NotificationDefinition<EventOf<Id>, Facts[Id]>;
};

export const catalog: Catalog = {
  "NTF-CMP-001": competitionCancelled,
  "NTF-CMP-004": competitionAutoCompleted,
  "NTF-REG-001": entriesSubmitted,
  "NTF-REG-003": entriesPromoted,
  "NTF-REG-004": entriesWithdrawnLate,
  "NTF-ID-007": invitedToClaim,
  "NTF-ID-008": invitationAccepted,
  "NTF-ID-009": guardianRequested,
  "NTF-ID-010": guardianRequestDecided,
  "NTF-ID-013": guardianLinkChanged,
  "NTF-ID-015": guardiansEndedAt18,
  "NTF-ID-016": guardianToldOfInvitation,
};

// The catalog: one definition for every event. A new notification adds an event (events.ts)
// and its definition here; the service does not change.
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import { competitionCancelled, type CancellationFacts } from "./ntf-cmp-001.ts";
import {
  entriesPromoted,
  entriesSubmitted,
  entriesWithdrawnLate,
  type RegistrationFacts,
} from "./ntf-reg.ts";

export interface Facts {
  "NTF-CMP-001": CancellationFacts;
  "NTF-REG-001": RegistrationFacts;
  "NTF-REG-003": RegistrationFacts;
  "NTF-REG-004": RegistrationFacts;
}

export type Catalog = {
  readonly [Id in NotificationId]: NotificationDefinition<EventOf<Id>, Facts[Id]>;
};

export const catalog: Catalog = {
  "NTF-CMP-001": competitionCancelled,
  "NTF-REG-001": entriesSubmitted,
  "NTF-REG-003": entriesPromoted,
  "NTF-REG-004": entriesWithdrawnLate,
};
